import { QueryClient } from "@tanstack/react-query";

/**
 * One place for the cache defaults, used by the app and by every test. No automatic retries:
 * polling refetches anyway, and a refusal or a `401` must reach the screen at once.
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}
