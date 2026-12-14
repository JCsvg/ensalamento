import { QueryClient } from "@tanstack/react-query";
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 } },
});
let token = "";
let refreshing: Promise<boolean> | undefined;
export type Data = Record<string, unknown>;
export async function api<T = Data>(
  path: string,
  method = "GET",
  body?: Data,
  retry = true,
): Promise<T> {
  const res = await fetch("/api/v1/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401 && retry && !path.startsWith("auth/")) {
    // As consultas simultâneas compartilham uma única rotação do cookie.
    refreshing ??= api("auth/refresh", "POST")
      .then(
        () => true,
        () => false,
      )
      .finally(() => (refreshing = undefined));
    if (await refreshing) return api(path, method, body, false);
  }
  const data = res.status === 204 ? {} : await res.json();
  if (!res.ok)
    throw Error(
      data.error?.message +
        " " +
        (data.error?.details?.conflicts ?? [])
          .map((c: Data) => c.label + " " + c.starts_at)
          .join(", "),
    );
  if (data.access_token) token = data.access_token;
  if (path === "auth/logout") token = "";
  return data;
}
