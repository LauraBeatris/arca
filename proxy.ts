import { NextResponse, type NextRequest } from "next/server";
import {
  DEFAULT_LANG,
  LANG_COOKIE,
  isLang,
  langFromAcceptLanguage,
} from "@/lib/lang";
import { siteUrl } from "@/lib/site";

/**
 * Picks the interface language for every page request.
 *
 * - `/en/...` is English, whatever the visitor chose before (a shared English
 *   link stays English).
 * - `/pt/...` is never a public URL: it redirects to the plain one.
 * - A plain URL is Portuguese, unless the visitor chose English with the
 *   switch (a cookie) or, having never chosen, their browser asks for English.
 *   Then it redirects to the same place under `/en`.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // The production site also answers at Vercel's own addresses (the project's
  // first one, arca-khaki-one.vercel.app, and each deployment's). Send those
  // to the real domain, so search engines and shared links meet one site.
  // Preview deployments keep their own address.
  const host = request.headers.get("host");
  if (
    process.env.VERCEL_ENV === "production" &&
    host &&
    host !== siteUrl.host
  ) {
    return NextResponse.redirect(new URL(pathname + search, siteUrl), 308);
  }

  // No page ends in punctuation, so send a URL that does to the page it
  // meant instead of a not-found page Google reports as "noindex". Two ways
  // one arrives: a URL copied out of running text keeps the sentence's full
  // stop ("…/en/poema/isto."), and Googlebot reads the string "/&" in
  // React's inline streaming script as a link and asks for "/&".
  const trimmed = pathname.replace(TRAILING_PUNCTUATION, "");
  if (trimmed !== pathname) {
    const url = request.nextUrl.clone();
    url.pathname = trimmed || "/";
    return NextResponse.redirect(url, 308);
  }

  if (pathname === "/en" || pathname.startsWith("/en/")) {
    return NextResponse.next();
  }

  if (pathname === "/pt" || pathname.startsWith("/pt/")) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(url, 308);
  }

  const chosen = request.cookies.get(LANG_COOKIE)?.value;
  const lang = isLang(chosen)
    ? chosen
    : langFromAcceptLanguage(request.headers.get("accept-language"));

  const url = request.nextUrl.clone();
  url.pathname = `/${lang}${pathname === "/" ? "" : pathname}`;
  url.search = search;
  if (lang !== DEFAULT_LANG) {
    const response = NextResponse.redirect(url, 307);
    response.headers.set("Vary", "Accept-Language, Cookie");
    return response;
  }
  return NextResponse.rewrite(url);
}

const TRAILING_PUNCTUATION = /[.,;:!&)\]]+$/;

export const config = {
  matcher: [
    // Pages only: not the translation API, Next's own files, or files with an
    // extension (the icon).
    "/((?!api/|_next/|.*\\.).*)",
    // And any URL ending in something other than a letter, digit or slash,
    // so punctuation stuck to the end of a page URL (see above) reaches the
    // proxy even though the first pattern skips it for holding a dot.
    "/((?!api/|_next/).*[^\\w/])",
  ],
};
