import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  createdAt: string;
  updatedAt: string;
}

const dataFile = fileURLToPath(new URL("../data/products.json", import.meta.url));
let pendingMutation: Promise<void> = Promise.resolve();

export async function readProducts(): Promise<Product[]> {
  try {
    const content = await readFile(dataFile, "utf8");
    const products: unknown = JSON.parse(content);
    if (!Array.isArray(products)) {
      throw new Error("The products data file must contain a JSON array.");
    }
    return products as Product[];
  } catch (error) {
    if (isMissingFile(error)) {
      await mkdir(dirname(dataFile), { recursive: true });
      await writeFile(dataFile, "[]\n", "utf8");
      return [];
    }
    throw error;
  }
}

export function mutateProducts<T>(
  mutation: (products: Product[]) => { products: Product[]; result: T },
): Promise<T> {
  const operation = pendingMutation.then(async () => {
    const currentProducts = await readProducts();
    const { products, result } = mutation(currentProducts);
    await persistProducts(products);
    return result;
  });

  pendingMutation = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}

async function persistProducts(products: Product[]): Promise<void> {
  await mkdir(dirname(dataFile), { recursive: true });
  const temporaryFile = `${dataFile}.tmp`;
  await writeFile(temporaryFile, `${JSON.stringify(products, null, 2)}\n`, "utf8");
  await rename(temporaryFile, dataFile);
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
