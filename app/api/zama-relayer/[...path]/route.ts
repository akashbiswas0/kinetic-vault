import { NextResponse } from "next/server";

const ZAMA_RELAYER_ORIGIN = "https://relayer.testnet.zama.org";

function buildTargetUrl(request: Request, pathSegments: string[]) {
  const incoming = pathSegments.join("/").replace(/^\/+/, "");
  const normalizedPath = incoming.startsWith("v2/")
    ? incoming
    : `v2/${incoming}`;
  const incomingUrl = new URL(request.url);
  const targetUrl = new URL(`${ZAMA_RELAYER_ORIGIN}/${normalizedPath}`);
  targetUrl.search = incomingUrl.search;

  return targetUrl;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const params = await context.params;
  const targetUrl = buildTargetUrl(request, params.path);

  try {
    const response = await fetch(targetUrl.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorLabel = "internal_server_error";
      if (response.status === 429) errorLabel = "rate_limited";
      if (response.status === 503) errorLabel = "readiness_check_timed_out";

      try {
        const upstreamJson = JSON.parse(errorText);
        return NextResponse.json(upstreamJson, { status: response.status });
      } catch {
        return NextResponse.json(
          {
            status: "failed",
            error: {
              label: errorLabel,
              message: `Relayer error ${response.status}: ${errorText.slice(0, 100)}`,
            },
          },
          { status: response.status },
        );
      }
    }

    const contentType =
      response.headers.get("content-type") ?? "application/json";
    const body = await response.text();

    // Ensure we always return JSON to satisfy the Relayer SDK
    if (!contentType.includes("application/json")) {
      return NextResponse.json({ data: body }, { status: response.status });
    }

    return new NextResponse(body, {
      status: response.status,
      headers: {
        "Content-Type": contentType,
      },
    });
  } catch (error) {
    console.error("Zama relayer proxy error:", error);
    return NextResponse.json(
      { error: "Internal proxy error", details: String(error) },
      { status: 500 },
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const params = await context.params;
  const targetUrl = buildTargetUrl(request, params.path);

  try {
    const contentType = request.headers.get("content-type");
    const body = contentType?.includes("json")
      ? JSON.stringify(await request.json())
      : await request.text();

    const response = await fetch(targetUrl.toString(), {
      method: "POST",
      headers: {
        "Content-Type": contentType || "application/json",
        Accept: "application/json",
      },
      body,
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorLabel = "internal_server_error";
      if (response.status === 429) errorLabel = "rate_limited";
      if (response.status === 400) errorLabel = "malformed_json";

      try {
        const upstreamJson = JSON.parse(errorText);
        return NextResponse.json(upstreamJson, { status: response.status });
      } catch {
        return NextResponse.json(
          {
            status: "failed",
            error: {
              label: errorLabel,
              message: `Relayer POST error ${response.status}: ${errorText.slice(0, 100)}`,
            },
          },
          { status: response.status },
        );
      }
    }

    const responseContentType =
      response.headers.get("content-type") ?? "application/json";
    const responseBody = await response.text();

    // Ensure we always return JSON to satisfy the Relayer SDK
    if (!responseContentType.includes("application/json")) {
      return NextResponse.json(
        { data: responseBody },
        { status: response.status },
      );
    }

    return new NextResponse(responseBody, {
      status: response.status,
      headers: {
        "Content-Type": responseContentType,
      },
    });
  } catch (error) {
    console.error("Zama relayer proxy POST error:", error);
    return NextResponse.json(
      { error: "Internal proxy error", details: String(error) },
      { status: 500 },
    );
  }
}
