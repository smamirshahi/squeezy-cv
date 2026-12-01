import { MouseEvent, useMemo, useSyncExternalStore } from "react";
import { Route, formatRoute, parseRoute } from "@shared/routing/routes";

const NAVIGATE_EVENT = "cv-navigate";

function readUrl(): string {
  return `${window.location.pathname}${window.location.search}`;
}

interface NavigateOptions {
  /** Replace the current history entry instead of adding one */
  replace?: boolean;
}

/**
 * Goes to a route inside the app (no page load). Editors save their edits themselves, so
 * leaving never asks.
 */
export function navigate(
  to: Route | string,
  options: NavigateOptions = {}
): void {
  const url = typeof to === "string" ? to : formatRoute(to);
  if (url === readUrl()) {
    return;
  }
  if (options.replace) {
    window.history.replaceState(null, "", url);
  } else {
    window.history.pushState(null, "", url);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

/**
 * The click handler of a link that points inside the app: a plain click navigates
 * without reloading; middle click, Ctrl/Cmd/Shift click and "open in new tab" keep their
 * normal browser behaviour because the element is a real link with an `href`.
 */
export function onAppLinkClick(
  event: MouseEvent<HTMLElement>,
  to: Route | string
): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  event.preventDefault();
  navigate(to);
}

function subscribe(listener: () => void): () => void {
  window.addEventListener("popstate", listener);
  window.addEventListener(NAVIGATE_EVENT, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(NAVIGATE_EVENT, listener);
  };
}

/** The current address as text; the route is made from it */
function useUrl(): string {
  return useSyncExternalStore(subscribe, readUrl, () => "/");
}

/** The route of the current address; updates on navigation, Back and Forward */
export function useRoute(): Route {
  const url = useUrl();
  return useMemo(() => {
    const [path, ...query] = url.split("?");
    return parseRoute(path, query.length > 0 ? `?${query.join("?")}` : "");
  }, [url]);
}
