import {
  KeyValuePair,
  NonDeprecatedCommonQueryParams,
  UrlBuilderOptions,
  UrlBuilderDomainParams,
  UrlBuilderOptionsTransformationOnly,
  UrlBuilderParams,
  UrlBuilderTransformationApiOptions,
  UrlBuilderTransformationOptions
} from "./UrlBuilderTypes";
import { BytescaleApiClientConfigUtils, encodeBytescaleQuerystringKVP } from "./generated";
import { isDefinedEntry } from "../../private/TypeUtils";
import { FilePathUtils } from "../../private/FilePathUtils";
import { AccountIdUtils } from "../../private/AccountIdUtils";
import { DomainUtils } from "../../private/DomainUtils";

export class UrlBuilder {
  /**
   * Builds a URL to either a raw file or a transformed file.
   *
   * Example 1) Getting a publicly-accessible raw file URL:
   *
   *   new UrlBuilder().url({ accountId: "1234abc", filePath: "/example.jpg" })
   *
   * Example 2) Getting a publicly-accessible image URL, resized to 500x500:
   *
   *   new UrlBuilder().url({ accountId: "1234abc", filePath: "/example.jpg", options: { transformation: { type: "image", params: { w: 500, h: 500, fit: "crop" } } } })
   *
   * Example 3) Getting a privately-accessible image URL, resized to 500x500 (requires 'AuthManager.beginAuthSession' to be called before accessing the URL):
   *
   *   new UrlBuilder().url({ accountId: "1234abc", filePath: "/example.jpg", options: { transformation: { type: "image", params: { w: 500, h: 500, fit: "crop" } }, auth: true } })
   *
   * Example 4) Getting a publicly-accessible image URL, resized using a transformation preset called "thumbnail" that was created manually in the Bytescale Dashboard:
   *
   *   new UrlBuilder().url({ accountId: "1234abc", filePath: "/example.jpg", options: { transformation: { type: "preset", preset: "thumbnail" } } })
   *
   * Example 5) Getting a URL on one of your account's File CDN domains (provide 'domain' instead of 'accountId'):
   *
   *   UrlBuilder.url({ domain: "files.example.com", filePath: "/example.jpg" })
   *
   * Example 6) Getting a URL on a File CDN domain that is mapped to a folder (also provide 'domainFolderPath'):
   *
   *   UrlBuilder.url({ domain: "files.example.com", domainFolderPath: "/photos", filePath: "/photos/example.jpg" })
   */
  static url(params: UrlBuilderParams | UrlBuilderDomainParams): string {
    return params.options?.transformation === undefined
      ? this.raw(params)
      : this.transformation(params, params.options);
  }

  private static raw(params: UrlBuilderParams | UrlBuilderDomainParams): string {
    const baseUrl = this.getBaseUrl(params, "raw");
    const commonParams = this.getCommonQueryParams(params.options ?? {});
    return this.addQueryParams(baseUrl, commonParams);
  }

  private static transformation(
    params: UrlBuilderParams | UrlBuilderDomainParams,
    trans: UrlBuilderTransformationOptions
  ): string {
    const baseUrl = this.getBaseUrl(
      params,
      trans.transformation === "preset" ? trans.transformationPreset : trans.transformation
    );
    const transParams = trans.transformation === "preset" ? [] : this.getTransformationParams(trans);
    const commonParams = this.getCommonQueryParams(params.options ?? {});
    const transCommonParams = this.getCommonTransformationQueryParams(trans);

    // This format puts "artifact" at the end, which isn't required, but is convention.
    return this.addQueryParams(baseUrl, [...transParams, ...commonParams, ...transCommonParams]);
  }

  /**
   * Returns the part of the URL before the delivery method, excluding the trailing "/":
   * "https://upcdn.io/1234abc" for an account ID, or "https://files.example.com" for a File CDN domain.
   */
  private static getUrlPrefix(params: UrlBuilderParams | UrlBuilderDomainParams): string {
    // Read both identifiers whichever type the caller used, so that JavaScript callers who pass both are told.
    const { accountId, domain }: Partial<UrlBuilderParams & UrlBuilderDomainParams> = params;
    if (accountId !== undefined && domain !== undefined) {
      throw new Error("Provide either the 'accountId' parameter or the 'domain' parameter, not both.");
    }
    if (domain === undefined) {
      if (!AccountIdUtils.isValid(accountId)) {
        throw new Error("The 'accountId' parameter must be a valid Bytescale account ID.");
      }
      return `${params.options?.cdnUrl ?? BytescaleApiClientConfigUtils.defaultCdnUrl}/${accountId}`;
    }
    if (!DomainUtils.isValid(domain)) {
      throw new Error("The 'domain' parameter must be a hostname, without 'https://', a port, or a path.");
    }
    if (params.options?.cdnUrl !== undefined) {
      throw new Error("The 'cdnUrl' option cannot be combined with the 'domain' parameter.");
    }
    // A File CDN domain belongs to one account, so its URLs carry no account ID.
    return `https://${domain.toLowerCase()}`;
  }

  private static getBaseUrl(params: UrlBuilderParams | UrlBuilderDomainParams, deliveryMethod: string): string {
    const urlPrefix = this.getUrlPrefix(params);
    const { filePath } = params;
    if (typeof filePath !== "string" || !filePath.startsWith("/")) {
      throw new Error("The 'filePath' parameter must begin with a '/' character.");
    }
    if (filePath.split("/").some(segment => segment === "." || segment === "..")) {
      throw new Error("The 'filePath' parameter must not contain '.' or '..' segments.");
    }

    // Match the CDN's delivery method syntax and reject encoded dots that browsers resolve as path segments.
    if (
      typeof deliveryMethod !== "string" ||
      !/^[a-zA-Z0-9_+=@~;%-][a-zA-Z0-9_.+=@~;%-]*$/.test(deliveryMethod) ||
      /^\.\.?$/.test(deliveryMethod.replace(/%2e/gi, "."))
    ) {
      throw new Error("The transformation must be a valid Bytescale delivery method or preset name.");
    }

    const filePathEncoded = FilePathUtils.encodeFilePath(this.getFilePathOnDomain(params, filePath));
    return `${urlPrefix}/${deliveryMethod}${filePathEncoded}`;
  }

  /**
   * Returns the file's path as it appears in the URL: relative to the folder the domain is mapped to.
   */
  private static getFilePathOnDomain(params: UrlBuilderParams | UrlBuilderDomainParams, filePath: string): string {
    const { accountId, domainFolderPath }: Partial<UrlBuilderParams & UrlBuilderDomainParams> = params;
    if (domainFolderPath === undefined) {
      return filePath;
    }
    if (accountId !== undefined) {
      throw new Error("The 'domainFolderPath' parameter can only be used with the 'domain' parameter.");
    }
    if (typeof domainFolderPath !== "string" || !domainFolderPath.startsWith("/")) {
      throw new Error("The 'domainFolderPath' parameter must begin with a '/' character.");
    }
    const folder = domainFolderPath.replace(/\/+$/, "");
    if (folder === "") {
      return filePath;
    }
    if (
      folder
        .substring(1)
        .split("/")
        .some(segment => segment === "" || segment === "." || segment === "..")
    ) {
      throw new Error("The 'domainFolderPath' parameter must not contain empty, '.' or '..' segments.");
    }
    if (!filePath.startsWith(`${folder}/`)) {
      throw new Error("The 'filePath' parameter must be inside the folder given by the 'domainFolderPath' parameter.");
    }
    return filePath.substring(folder.length);
  }

  private static getCommonTransformationQueryParams(trans: UrlBuilderTransformationOptions): KeyValuePair[] {
    return this.makeQueryParams<keyof UrlBuilderOptionsTransformationOnly>(
      {
        cacheOnly: null,
        cachePermanently: null,
        // Keep this as the last param: this is required for certain transformations, such as async HLS jobs. For example,
        // given an artifact '!f=hls-h264&artifact=/video.m3u8' that returns a master M3U8 playlist containing relative
        // links to child M3U8 playlists (e.g. 'child1.m3u8'), when the child URLs inside the master M3U8 file are resolved
        // by the browser, the 'child1.m3u8' path essentially replaces everything after the '/' on the master M3U8 URL.
        // Thus, if query params existed after the 'artifact' param, they would be wiped out, causing the child M3U8
        // playlist to suddenly reference a different transformation.
        artifact: null
      },
      {
        cacheOnly: "cache_only",
        cachePermanently: "cache_perm"
      }
    )(trans);
  }

  private static getCommonQueryParams(params: UrlBuilderOptions): KeyValuePair[] {
    return this.makeQueryParams<keyof NonDeprecatedCommonQueryParams>(
      {
        cache: null,
        cacheTtl: null,
        cacheTtl404: null,
        version: null,
        forceDownloadPrompt: null
      },
      {
        cacheTtl: "cache_ttl",
        cacheTtl404: "cache_ttl_404",
        forceDownloadPrompt: "download"
      }
    )(params);
  }

  /**
   * Masks the querystring params per the 'keys' array.
   *
   * Order sensitive: querystring params will appear per the order of the 'keys' array.
   */
  private static makeQueryParams<T extends string>(
    keyPrototype: Record<T, null>,
    keyOverrides: Partial<Record<T, string>>
  ): (data: Partial<Record<T, string | number | boolean>>) => KeyValuePair[] {
    return data => {
      const result: KeyValuePair[] = [];
      const keys = Object.keys(keyPrototype) as T[];
      keys.forEach(key => {
        const value = data[key];
        if (value !== undefined) {
          result.push([keyOverrides[key] ?? key, value.toString()]);
        }
      });
      return result;
    };
  }

  private static getTransformationParams(trans: UrlBuilderTransformationApiOptions): KeyValuePair[] {
    const params = trans.transformationParams;
    if (params === undefined) {
      return [];
    }

    const serializeObj = (obj: any): KeyValuePair[] =>
      Object.entries(obj)
        .filter(isDefinedEntry)
        .map(([key, value]) => [key, (value as string | number | boolean).toString()]);

    return Array.isArray(params) ? params.flatMap(serializeObj) : serializeObj(params);
  }

  private static addQueryParams(baseUrl: string, params: KeyValuePair[]): string {
    if (params.length === 0) {
      return baseUrl;
    }
    return `${baseUrl}?${params.map(([key, value]) => encodeBytescaleQuerystringKVP(key, value)).join("&")}`;
  }
}
