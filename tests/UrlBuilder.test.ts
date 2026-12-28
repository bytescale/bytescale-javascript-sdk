import { UrlBuilder, UrlBuilderParams } from "../src/public/shared";

describe("UrlBuilder", () => {
  test.each(["", "1234ab", "1234abcd", "1234ab0", "1234/bc"])("rejects invalid account ID %j", accountId => {
    expect(() => UrlBuilder.url({ accountId, filePath: "/example.jpg" })).toThrow("valid Bytescale account ID");
  });

  test("requires an absolute file path", () => {
    expect(() => UrlBuilder.url({ accountId: "1234abc", filePath: "example.jpg" })).toThrow("must begin with a '/'");
  });

  test.each(["/.", "/..", "/photos/./example.jpg", "/photos/.."])("rejects a dot segment in %j", filePath => {
    expect(() => UrlBuilder.url({ accountId: "1234abc", filePath })).toThrow("must not contain '.' or '..' segments");
  });

  test.each([
    { transformation: "image" } as const,
    { transformation: "preset", transformationPreset: "thumbnail" } as const
  ])("rejects a dot segment for transformation $transformation", options => {
    expect(() => UrlBuilder.url({ accountId: "1234abc", filePath: "/photos/.", options })).toThrow(
      "must not contain '.' or '..' segments"
    );
  });

  test.each([".", "%2E", "thumbnail/preview"])("rejects an invalid preset name %j", transformationPreset => {
    expect(() =>
      UrlBuilder.url({
        accountId: "1234abc",
        filePath: "/example.jpg",
        options: { transformation: "preset", transformationPreset }
      })
    ).toThrow("valid Bytescale delivery method or preset name");
  });

  test("preserves literal dots and percent text in file names on a custom CDN", () => {
    expect(
      UrlBuilder.url({
        accountId: "1Abcijk",
        filePath: "/.hidden//%2e/report..v2!.jpg",
        options: {
          cdnUrl: "https://cdn.example.com/assets",
          transformation: "preset",
          transformationPreset: "large.v2"
        }
      })
    ).toBe("https://cdn.example.com/assets/1Abcijk/large.v2/.hidden//%252e/report..v2%21.jpg");
  });

  test("raw file without params", () => {
    const actual = UrlBuilder.url({ accountId: "1234abc", filePath: "/example.jpg" });
    const expected = "https://upcdn.io/1234abc/raw/example.jpg";
    expect(actual).toEqual(expected);
  });

  test("raw file with one param", () => {
    const actual = UrlBuilder.url({ accountId: "1234abc", filePath: "/example.jpg", options: { auth: true } });
    const expected = "https://upcdn.io/1234abc/raw/example.jpg";
    expect(actual).toEqual(expected);
  });

  test("raw file with multiple params", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: { auth: true, cache: true, version: "42" }
    });
    const expected = "https://upcdn.io/1234abc/raw/example.jpg?cache=true&version=42";
    expect(actual).toEqual(expected);
  });

  test("raw file with rewritten params", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: { auth: true, cache: true, cacheTtl: 100 } // cacheTtl is rewritten to cache_ttl
    });
    const expected = "https://upcdn.io/1234abc/raw/example.jpg?cache=true&cache_ttl=100";
    expect(actual).toEqual(expected);
  });

  test("transformation preset without params", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: { transformation: "preset", transformationPreset: "thumbnail" }
    });
    const expected = "https://upcdn.io/1234abc/thumbnail/example.jpg";
    expect(actual).toEqual(expected);
  });

  test("transformation preset with one param", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: { transformation: "preset", transformationPreset: "thumbnail", artifact: "/foo" }
    });
    const expected = "https://upcdn.io/1234abc/thumbnail/example.jpg?artifact=/foo";
    expect(actual).toEqual(expected);
  });

  test("transformation preset with multiple params", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: { transformation: "preset", transformationPreset: "thumbnail", artifact: "/foo" }
    });
    const expected = "https://upcdn.io/1234abc/thumbnail/example.jpg?artifact=/foo";
    expect(actual).toEqual(expected);
  });

  test("transformation preset with rewritten params", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: {
        transformation: "preset",
        transformationPreset: "thumbnail",
        artifact: "/foo",
        cachePermanently: false
      }
    });
    const expected = "https://upcdn.io/1234abc/thumbnail/example.jpg?cache_perm=false&artifact=/foo";
    expect(actual).toEqual(expected);
  });

  test("transformation API without params", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: {
        transformation: "image"
      }
    });
    const expected = "https://upcdn.io/1234abc/image/example.jpg";
    expect(actual).toEqual(expected);
  });

  test("transformation API with one param", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: {
        transformation: "image",
        transformationParams: {
          w: 42
        }
      }
    });
    const expected = "https://upcdn.io/1234abc/image/example.jpg?w=42";
    expect(actual).toEqual(expected);
  });

  test("transformation API with a mix of params", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: {
        transformation: "image",
        transformationParams: {
          w: 42,
          h: 50
        },
        cachePermanently: "auto",
        artifact: "/foo",
        version: "50",
        auth: true
      }
    });
    const expected = "https://upcdn.io/1234abc/image/example.jpg?w=42&h=50&version=50&cache_perm=auto&artifact=/foo";
    expect(actual).toEqual(expected);
  });

  test("elide null and undefined", () => {
    const actual = UrlBuilder.url({
      accountId: "1234abc",
      filePath: "/example.jpg",
      options: {
        transformation: "image",
        transformationParams: {
          w: undefined,
          h: null,
          r: 52
        },
        auth: true
      }
    });
    const expected = "https://upcdn.io/1234abc/image/example.jpg?r=52";
    expect(actual).toEqual(expected);
  });

  test("keeps the parameter type of earlier releases usable as it was", () => {
    // Each of these compiled against SDK 3.63.0, so each must still compile.
    interface ParamsWithExtras extends UrlBuilderParams {
      label: string;
    }
    const extended: ParamsWithExtras = { accountId: "1234abc", filePath: "/example.jpg", label: "x" };
    const accountId: string = extended.accountId;
    const build: (params: UrlBuilderParams) => string = params => UrlBuilder.url(params);
    const requiredKeys: Array<keyof UrlBuilderParams> = ["accountId", "filePath", "options"];

    expect(build(extended)).toEqual(`https://upcdn.io/${accountId}/raw/example.jpg`);
    expect(requiredKeys).toHaveLength(3);
  });

  describe("with a File CDN domain", () => {
    test("builds a raw URL without the account ID", () => {
      expect(UrlBuilder.url({ domain: "files.example.com", filePath: "/photos/cat 1.jpg" })).toEqual(
        "https://files.example.com/raw/photos/cat%201.jpg"
      );
    });

    test("builds a transformation URL without the account ID", () => {
      expect(
        UrlBuilder.url({
          domain: "x41316232433364.files.example.com",
          filePath: "/example.jpg",
          options: { transformation: "image", transformationParams: { w: 42, h: 50 }, version: "2" }
        })
      ).toEqual("https://x41316232433364.files.example.com/image/example.jpg?w=42&h=50&version=2");
    });

    test("builds a preset URL without the account ID", () => {
      expect(
        UrlBuilder.url({
          domain: "files.example.com",
          filePath: "/example.jpg",
          options: { transformation: "preset", transformationPreset: "thumbnail" }
        })
      ).toEqual("https://files.example.com/thumbnail/example.jpg");
    });

    test("lower-cases the domain", () => {
      expect(UrlBuilder.url({ domain: "Files.Example.COM", filePath: "/a.jpg" })).toEqual(
        "https://files.example.com/raw/a.jpg"
      );
    });

    test.each([
      "",
      "localhost",
      "https://files.example.com",
      "files.example.com/",
      "files.example.com/photos",
      "files.example.com:8443",
      "files.example.com.",
      "-files.example.com",
      "files..example.com",
      "user@files.example.com",
      "files.example.com?x=1"
    ])("rejects %j, which is not a hostname", domain => {
      expect(() => UrlBuilder.url({ domain, filePath: "/example.jpg" })).toThrow("must be a hostname");
    });

    test("rejects an account ID and a domain together", () => {
      const params = { accountId: "1234abc", domain: "files.example.com", filePath: "/example.jpg" };
      expect(() => UrlBuilder.url(params as unknown as Parameters<typeof UrlBuilder.url>[0])).toThrow("not both");
    });

    test("rejects a custom CDN URL with a domain", () => {
      expect(() =>
        UrlBuilder.url({ domain: "files.example.com", filePath: "/a.jpg", options: { cdnUrl: "https://cdn.test" } })
      ).toThrow("cannot be combined");
    });

    test("still validates the file path", () => {
      expect(() => UrlBuilder.url({ domain: "files.example.com", filePath: "/photos/.." })).toThrow(
        "must not contain '.' or '..' segments"
      );
    });

    describe("that is mapped to a folder", () => {
      const domain = "files.example.com";

      test("builds a URL relative to the folder", () => {
        expect(
          UrlBuilder.url({ domain, domainFolderPath: "/my photos", filePath: "/my photos/2026/cat 1.jpg" })
        ).toEqual("https://files.example.com/raw/2026/cat%201.jpg");
        expect(
          UrlBuilder.url({
            domain,
            domainFolderPath: "/photos/",
            filePath: "/photos/cat.jpg",
            options: { transformation: "image", transformationParams: { w: 42 } }
          })
        ).toEqual("https://files.example.com/image/cat.jpg?w=42");
      });

      test.each(["/", "//"])("keeps the whole path for the folder %j, which is the whole account", domainFolderPath => {
        expect(UrlBuilder.url({ domain, domainFolderPath, filePath: "/photos/cat.jpg" })).toEqual(
          "https://files.example.com/raw/photos/cat.jpg"
        );
      });

      test.each([
        ["/photos", "/videos/cat.mp4"],
        ["/photos", "/photos-old/cat.jpg"],
        ["/photos/cat.jpg", "/photos/cat.jpg"],
        ["/photos/2026", "/photos/cat.jpg"]
      ])("rejects the folder %j for the file %j, which is outside it", (domainFolderPath, filePath) => {
        expect(() => UrlBuilder.url({ domain, domainFolderPath, filePath })).toThrow("must be inside the folder");
      });

      test.each([
        ["photos", "must begin with a '/' character"],
        ["", "must begin with a '/' character"],
        ["/photos/../videos", "must not contain empty, '.' or '..' segments"],
        ["/photos/./2026", "must not contain empty, '.' or '..' segments"],
        ["/photos//2026", "must not contain empty, '.' or '..' segments"]
      ])("rejects the folder %j", (domainFolderPath, message) => {
        expect(() => UrlBuilder.url({ domain, domainFolderPath, filePath: "/photos/cat.jpg" })).toThrow(message);
      });

      test("rejects a folder with an account ID", () => {
        const params = { accountId: "1234abc", domainFolderPath: "/photos", filePath: "/photos/cat.jpg" };
        expect(() => UrlBuilder.url(params as unknown as Parameters<typeof UrlBuilder.url>[0])).toThrow(
          "can only be used with the 'domain' parameter"
        );
      });
    });
  });
});
