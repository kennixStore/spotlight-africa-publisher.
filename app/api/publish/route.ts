import { NextRequest, NextResponse } from "next/server";
import { readSession, writeSession, type BloggerSession } from "@/lib/session";

export const runtime = "nodejs";

function json(data: Record<string, unknown>, status = 200, session?: BloggerSession) {
  const response = NextResponse.json(data, { status });
  if (session) writeSession(response, session);
  return response;
}

async function googleJson(url: string, token: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

export async function POST(request: NextRequest) {
  let session = readSession(request);
  if (!session) return json({ error: "Your Google account is not connected. Please connect it again." }, 401);

  let refreshedSession: BloggerSession | undefined;
  if (session.expires_at <= Date.now() + 30_000) {
    if (!session.refresh_token || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return json({ error: "Your Google session has expired. Please disconnect and reconnect your Google account." }, 401);
    }
    try {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID,
          client_secret: process.env.GOOGLE_CLIENT_SECRET,
          refresh_token: session.refresh_token,
          grant_type: "refresh_token",
        }),
        cache: "no-store",
      });
      const tokenData = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenData.access_token) {
        return json({ error: "Your Google session could not be refreshed. Please reconnect your Google account." }, 401);
      }
      session = {
        access_token: tokenData.access_token,
        refresh_token: session.refresh_token,
        expires_at: Date.now() + Number(tokenData.expires_in || 3600) * 1000 - 60_000,
      };
      refreshedSession = session;
    } catch {
      return json({ error: "Could not refresh your Google session. Please try reconnecting." }, 502);
    }
  }

  let body: { title?: unknown; content?: unknown; labels?: unknown; draft?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "The article data was not valid JSON." }, 400, refreshedSession);
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const labels = Array.isArray(body.labels)
    ? body.labels.filter((label): label is string => typeof label === "string").map(label => label.trim()).filter(Boolean)
    : [];
  const draft = body.draft === true;

  if (!title || !content) return json({ error: "Please provide both an article title and content." }, 400, refreshedSession);

  const blogUrl = process.env.BLOGGER_BLOG_URL;
  if (!blogUrl) return json({ error: "BLOGGER_BLOG_URL is not configured in Vercel." }, 500, refreshedSession);

  try {
    const lookupUrl = new URL("https://www.googleapis.com/blogger/v3/blogs/byurl");
    lookupUrl.searchParams.set("url", blogUrl);
    const blogLookup = await googleJson(lookupUrl.toString(), session.access_token);
    if (!blogLookup.response.ok || !blogLookup.data.id) {
      const message = blogLookup.data?.error?.message || "Google could not find the Blogger site for this account.";
      return json({ error: message }, blogLookup.response.status || 502, refreshedSession);
    }

    const insertUrl = new URL(
      `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(String(blogLookup.data.id))}/posts/`
    );
    if (draft) insertUrl.searchParams.set("isDraft", "true");

    const post = await googleJson(insertUrl.toString(), session.access_token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "blogger#post",
        title,
        content,
        labels,
      }),
    });

    if (!post.response.ok) {
      const message = post.data?.error?.message || "Blogger could not save the article.";
      return json({ error: message }, post.response.status || 502, refreshedSession);
    }

    return json({
      ok: true,
      draft,
      message: draft ? "Article saved as a Blogger draft." : "Article published successfully.",
      url: post.data.url || null,
      id: post.data.id || null,
    }, 200, refreshedSession);
  } catch {
    return json({ error: "Could not reach the Blogger API. Please try again." }, 502, refreshedSession);
  }
}
