import { QueryClient } from "@tanstack/react-query";

/**
 * One place for the cache defaults, used by the app and by every test. No automatic retries:
 * polling refetches anyway, and a refusal or a `401` must reach the screen at once.
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // The server is on this computer: a browser that says it is offline can still reach it,
      // and a request held for the network would leave a card looking saved when it is not.
      queries: { retry: false, networkMode: "always" },
      mutations: { networkMode: "always" },
    },
  });
}
