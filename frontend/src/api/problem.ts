/** Every failed call becomes an `ApiProblem`; the UI never sees a raw response. */

export type GateFailure = { code: string; message: string };

export class ApiProblem extends Error {
  readonly status: number;
  readonly code: string;
  readonly gates: GateFailure[];
  readonly fields: string[];
  readonly retryAfter: number | null;

  constructor(init: {
    status: number;
    code: string;
    message: string;
    gates?: GateFailure[];
    fields?: string[];
    retryAfter?: number | null;
  }) {
    super(init.message);
    this.name = "ApiProblem";
    this.status = init.status;
    this.code = init.code;
    this.gates = init.gates ?? [];
    this.fields = init.fields ?? [];
    this.retryAfter = init.retryAfter ?? null;
  }
}

type Result<T> = { data?: T; error?: unknown; response: Response };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function gatesOf(value: unknown): GateFailure[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) =>
    isRecord(item) && typeof item.code === "string" && typeof item.message === "string"
      ? [{ code: item.code, message: item.message }]
      : [],
  );
}

function fieldsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!isRecord(item) || !Array.isArray(item.loc)) return [];
    const path = item.loc.filter((part, index) => !(index === 0 && part === "body"));
    return path.length > 0 ? [path.join(".")] : [];
  });
}

function retryAfterOf(response: Response): number | null {
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

function problemFrom(error: unknown, response: Response): ApiProblem {
  const status = response.status;
  if (isRecord(error) && typeof error.code === "string" && typeof error.message === "string") {
    return new ApiProblem({
      status,
      code: error.code,
      message: error.message,
      gates: gatesOf(error.gates),
      fields: fieldsOf(error.errors),
      retryAfter: retryAfterOf(response),
    });
  }
  return new ApiProblem({ status, code: "unexpected", message: `Unexpected answer (${status}).` });
}

/** The data of a successful call, or an `ApiProblem` thrown for any failure. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await call;
  } catch {
    throw new ApiProblem({ status: 0, code: "network", message: "The server cannot be reached." });
  }
  if (result.error !== undefined || !result.response.ok) {
    throw problemFrom(result.error, result.response);
  }
  return result.data as T;
}
