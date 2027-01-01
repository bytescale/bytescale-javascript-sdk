import { UploadManager } from "../src/index.node";
import nodeFetch from "node-fetch";
import * as http from "http";
import { AddressInfo } from "net";
import { Readable } from "stream";

const partSize = 100_000;
const size = partSize * 3;
const chunkSize = 10_000;
const tooShortError = /Stream finished processing earlier than expected/;

/**
 * Yields 'bytes' bytes, then ends (or throws, if an error is given).
 */
function makeStream(bytes: number, error?: Error): Readable {
  async function* generate(): AsyncGenerator<Buffer> {
    for (let sent = 0; sent < bytes; sent += chunkSize) {
      yield Buffer.alloc(chunkSize, 1);
      await new Promise(resolve => setTimeout(resolve, 1));
    }
    if (error !== undefined) {
      throw error;
    }
  }
  return Readable.from(generate(), { objectMode: false });
}

describe.each([
  ["built-in fetch", undefined],
  ["node-fetch", nodeFetch as any]
])("UploadManager source streams (%s)", (_name, fetchApi) => {
  let server: http.Server;
  let apiUrl: string;
  let bytesReceived: number;
  let unhandled: unknown[];
  const onUnhandled = (e: unknown): void => {
    unhandled.push(e);
  };

  const makePart = (index: number): object => ({
    uploadId: "upload",
    uploadPartIndex: index,
    uploadUrl: `${apiUrl}/storage/${index}`,
    range: { inclusiveStart: index * partSize, inclusiveEnd: (index + 1) * partSize - 1 }
  });

  const getResponse = (method: string, url: string): object => {
    if (method === "POST") {
      return {
        uploadId: "upload",
        file: { accountId: "1234abc", filePath: "/file", fileUrl: "https://example.com/file" },
        uploadParts: { count: size / partSize, first: makePart(0) }
      };
    }
    return method === "GET" ? makePart(Number(url.split("/").pop())) : { status: "Completed", etag: "etag" };
  };

  beforeEach(async () => {
    bytesReceived = 0;
    unhandled = [];
    process.on("unhandledRejection", onUnhandled);
    server = http.createServer((request, response) => {
      const url = request.url ?? "";
      const isStorage = url.startsWith("/storage/");
      request.on("error", () => {}); // The client aborts the request when its source stream fails.
      request.on("data", (data: Buffer) => {
        bytesReceived += isStorage ? data.byteLength : 0;
      });
      request.on("end", () => {
        response.setHeader("etag", '"etag"');
        response.setHeader("content-type", "application/json");
        response.end(isStorage ? undefined : JSON.stringify(getResponse(request.method ?? "", url)));
      });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    process.removeListener("unhandledRejection", onUnhandled);
    (server as any).closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  const upload = async (data: Readable): Promise<unknown> =>
    await new UploadManager({ fetchApi, apiUrl, apiKey: "secret_1234abcAAAAAAAAAAAAAAAAAAAAAAA" }).upload({
      data,
      size
    });

  const expectNoUnhandledRejections = async (): Promise<void> => {
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(unhandled).toEqual([]);
  };

  test("upload a complete stream", async () => {
    await expect(upload(makeStream(size))).resolves.toMatchObject({ filePath: "/file", etag: "etag" });
    expect(bytesReceived).toEqual(size);
    await expectNoUnhandledRejections();
  });

  test("upload part of a larger stream", async () => {
    await expect(upload(makeStream(size + partSize))).resolves.toMatchObject({ filePath: "/file", etag: "etag" });
    expect(bytesReceived).toEqual(size);
    await expectNoUnhandledRejections();
  });

  // 0 = before the first byte, 1.5 = while a part is being uploaded, 2 = on the boundary between two parts.
  test.each([0, 1.5, 2])("reject with the stream's error if it fails after %s parts", async parts => {
    const error = new Error("source connection reset");
    await expect(upload(makeStream(partSize * parts, error))).rejects.toBe(error);
    await expectNoUnhandledRejections();
  });

  test.each([0, 1.5, 2])("reject if the stream ends after %s parts", async parts => {
    await expect(upload(makeStream(partSize * parts))).rejects.toThrow(tooShortError);
    await expectNoUnhandledRejections();
  });
});
