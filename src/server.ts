import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mutateProducts, readProducts, type Product } from "./products-store.js";

const port = Number(process.env.PORT ?? 3000);
const maxBodyBytes = 1024 * 1024;
const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const server = createServer((request, response) => {
  void handleRequest(request, response).catch((error: unknown) => {
    if (response.headersSent) {
      response.destroy(error instanceof Error ? error : undefined);
      return;
    }

    const status = error instanceof HttpError ? error.status : 500;
    const message = error instanceof Error ? error.message : "Internal server error";
    sendJson(response, status, { error: status === 500 ? "Internal server error" : message });
    if (status === 500) {
      console.error(error);
    }
  });
});

server.listen(port, () => {
  console.log(`Shop API listening on http://localhost:${port}`);
});

async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const collectionPath = "/api/products";
  const itemMatch = pathname.match(/^\/api\/products\/([^/]+)$/);

  if (pathname === "/health" && request.method === "GET") {
    sendJson(response, 200, { healthy: true, version });
    return;
  }

  if (pathname === collectionPath && request.method === "GET") {
    sendJson(response, 200, await readProducts());
    return;
  }

  if (pathname === collectionPath && request.method === "POST") {
    const input = parseProductInput(await readJsonBody(request));
    const now = new Date().toISOString();
    const product: Product = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
    };

    await mutateProducts((products) => ({ products: [...products, product], result: undefined }));
    response.setHeader("Location", `${collectionPath}/${product.id}`);
    sendJson(response, 201, product);
    return;
  }

  if (itemMatch && (request.method === "GET" || request.method === "PATCH")) {
    let id: string;
    try {
      id = decodeURIComponent(itemMatch[1]);
    } catch {
      throw new HttpError(400, "Product ID is not valid URL encoding.");
    }

    if (request.method === "GET") {
      const product = (await readProducts()).find((entry) => entry.id === id);
      if (!product) {
        throw new HttpError(404, "Product not found.");
      }
      sendJson(response, 200, product);
      return;
    }

    const updates = parseProductInput(await readJsonBody(request), true);
    const product = await mutateProducts((products) => {
      const index = products.findIndex((entry) => entry.id === id);
      if (index === -1) {
        throw new HttpError(404, "Product not found.");
      }
      const updatedProduct: Product = {
        ...products[index],
        ...updates,
        updatedAt: new Date().toISOString(),
      };
      products[index] = updatedProduct;
      return { products, result: updatedProduct };
    });
    sendJson(response, 200, product);
    return;
  }

  if (pathname === collectionPath || itemMatch) {
    response.setHeader("Allow", pathname === collectionPath ? "GET, POST" : "GET, PATCH");
    throw new HttpError(405, "Method not allowed.");
  }

  throw new HttpError(404, "Route not found.");
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBodyBytes) {
      throw new HttpError(413, "Request body is too large.");
    }
    chunks.push(buffer);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

function parseProductInput(value: unknown, partial = false): Omit<Product, "id" | "createdAt" | "updatedAt"> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "Request body must be a JSON object.");
  }

  const input = value as Record<string, unknown>;
  const result: Partial<Omit<Product, "id" | "createdAt" | "updatedAt">> = {};

  if (!partial || "name" in input) {
    if (typeof input.name !== "string" || input.name.trim().length === 0) {
      throw new HttpError(400, "name must be a non-empty string.");
    }
    result.name = input.name.trim();
  }

  if (!partial || "price" in input) {
    if (typeof input.price !== "number" || !Number.isFinite(input.price) || input.price < 0) {
      throw new HttpError(400, "price must be a non-negative number.");
    }
    result.price = input.price;
  }

  if (!partial || "description" in input) {
    if (input.description === undefined && !partial) {
      result.description = "";
    } else if (typeof input.description !== "string") {
      throw new HttpError(400, "description must be a string.");
    } else {
      result.description = input.description;
    }
  }

  if (!partial || "stock" in input) {
    if (input.stock === undefined && !partial) {
      result.stock = 0;
    } else if (!Number.isInteger(input.stock) || (input.stock as number) < 0) {
      throw new HttpError(400, "stock must be a non-negative integer.");
    } else {
      result.stock = input.stock as number;
    }
  }

  return result as Omit<Product, "id" | "createdAt" | "updatedAt">;
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
}
