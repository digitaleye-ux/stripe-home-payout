import { readFileSync } from "node:fs";
import { join } from "node:path";

export const FIXTURES_DIR = join(process.cwd(), "fixtures");

export function readFixture(caseName: string): string {
  return readFileSync(join(FIXTURES_DIR, `${caseName}.csv`), "utf8");
}
