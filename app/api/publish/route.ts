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
    headers: { Authorization: `Bearer ${token}`, ...(init?.headers || {}) },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

type Article = { title: string; content: string; labels: string[] };

function parseArticle(value: unknown): Article | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const title = typeof item.title === "string" ? item.title.trim() : "";
  const content = typeof item.content === "string" ? item.content.trim() : "";
  if (!title || !content) return null;
  const labels = Array.isArray(item.labels)
    ? item.labels.filter((label): label is string => typeof label === "string").map(label => label.trim()).filter(Boolean)
    : [];
  return { title, content, labels };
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

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ error: "The article data must be a JSON object." }, 400, refreshedSession);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "The article data was not valid JSON." }, 400, refreshedSession);
  }

  const draft = body.draft === true;
  const isBatch = Array.isArray(body.articles);
  let articles: Article[];

  if (isBatch) {
    const raw = body.articles as unknown[];
    if (raw.length < 1 || raw.length > 10) {
      return json({ error: "Bulk publishing accepts between 1 and 10 articles per request." }, 400, refreshedSession);
    }
    articles = raw.map(parseArticle).filter((item): item is Article => item !== null);
    if (articles.length !== raw.length) {
      return json({ error: "Every article must contain a non-empty title and content. Each article may also include a labels array." }, 400, refreshedSession);
    }
  } else {
    const article = parseArticle(body);
    if (!article) return json({ error: "Please provide both an article title and content." }, 400, refreshedSession);
    articles = [article];
  }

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

    const blogId = encodeURIComponent(String(blogLookup.data.id));
    const results: Array<Record<string, unknown>> = [];
    for (const article of articles) {
      try {
        const insertUrl = new URL(`https://www.googleapis.com/blogger/v3/blogs/${blogId}/posts/`);
        if (draft) insertUrl.searchParams.set("isDraft", "true");
        const post = await googleJson(insertUrl.toString(), session.access_token, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "blogger#post", title: article.title, content: article.content, labels: article.labels }),
        });
        if (!post.response.ok) {
          results.push({ title: article.title, ok: false, error: post.data?.error?.message || "Blogger could not save this article." });
        } else {
          results.push({ title: article.title, ok: true, id: post.data.id || null, url: post.data.url || null });
        }
      } catch {
        results.push({ title: article.title, ok: false, error: "Could not reach Blogger while saving this article." });
      }
    }

    const succeeded = results.filter(item => item.ok === true).length;
    const failed = results.length - succeeded;
    return json({
      ok: failed === 0,
      draft,
      total: results.length,
      succeeded,
      failed,
      message: draft ? `${succeeded} of ${results.length} articles saved as drafts.` : `${succeeded} of ${results.length} articles published.`,
      results,
    }, 200, refreshedSession);
  } catch {
    return json({ error: "Could not reach the Blogger API. Please try again." }, 502, refreshedSession);
  }
}
