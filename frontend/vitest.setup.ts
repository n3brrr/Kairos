import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { verifyAndRestoreFetch } from "./src/test/mockFetch";

afterEach(() => {
  cleanup();
  verifyAndRestoreFetch();
});
