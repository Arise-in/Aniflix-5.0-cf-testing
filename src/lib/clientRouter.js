"use client"

/**
 * Client-Side Navigation Router with History API
 * 
 * Enables seamless page transitions without full page reloads.
 * Uses pushState/replaceState for URL management and partial component re-renders.
 * 
 * Key features:
 * - Shallow routing (URL updates without navigation)
 * - popstate event handling for browser back/forward
 * - Partial rendering on route change
 * - State preservation across navigation
 */

import { useState, useEffect } from 'react';

export class ClientRouter {
  constructor() {
    this.listeners = new Map();
    this.currentRoute = this.parseCurrentRoute();
    this.previousRoute = null;
    this.isNavigating = false;
    this.navigationStack = [];
    this.nextRouter = null; // Next.js router instance

    this.initializeListeners();
  }

  /**
   * Inject Next.js router for full transitions
   */
  setNextRouter(router) {
    this.nextRouter = router;
  }

  /**
   * Initialize popstate and link click listeners
   */
  initializeListeners() {
    if (typeof window === 'undefined') return;

    // Handle browser back/forward buttons
    window.addEventListener('popstate', (e) => this.handlePopState(e));

    // Intercept internal link clicks for client-side navigation
    document.addEventListener('click', (e) => this.handleLinkClick(e));
  }

  /**
   * Parse current URL into route object
   */
  parseCurrentRoute() {
    if (typeof window === 'undefined') return null;

    const pathname = window.location.pathname;
    const search = new URLSearchParams(window.location.search);

    return {
      pathname,
      search: Object.fromEntries(search),
      hash: window.location.hash,
      fullPath: window.location.href,
      timestamp: Date.now(),
    };
  }

  /**
   * Handle popstate (browser back/forward buttons)
   */
  handlePopState(event) {
    this.previousRoute = this.currentRoute;
    this.currentRoute = this.parseCurrentRoute();

    console.log('[Router] popstate:', this.currentRoute);

    // Emit route change event
    this.emit('route-change', {
      route: this.currentRoute,
      state: event.state,
      isPop: true,
    });
  }

  /**
   * Handle internal link clicks for client-side navigation
   */
  handleLinkClick(event) {
    const link = event.target.closest('a');
    if (!link) return;

    // Check if it's an internal link
    const href = link.getAttribute('href');
    if (!href || href.startsWith('http') || href.startsWith('//') || href.startsWith('mailto:')) {
      return; // Let external links handle normally
    }

    // Shallow navigation is only for the SAME anime on the watch page
    let isShallowTarget = false;
    const watchPattern = '/anime/watch/[...params]';
    const targetUrl = this.parseURL(href);
    const targetPath = targetUrl.pathname;

    // Check if the target is a watch page
    if (this.matchPath(watchPattern, targetPath)) {
      const currentPath = window.location.pathname;
      // Must ALREADY be on a watch page for the same anime to do shallow navigation
      if (this.matchPath(watchPattern, currentPath)) {
        const currentParams = this.getParams(watchPattern, currentPath);
        const nextParams = this.getParams(watchPattern, targetPath);

        // Match anime ID (first param)
        if (currentParams.params?.[0] && nextParams.params?.[0] && currentParams.params[0] === nextParams.params[0]) {
          isShallowTarget = true;
        }
      }
    }

    // Determine navigation mode
    const isShallow = link.dataset.shallow === 'true' || (isShallowTarget && link.dataset.clientNavigation !== 'false');

    // Only prevent default if we can handle the navigation
    if (isShallow || this.nextRouter) {
      event.preventDefault();
      this.navigate(href, { shallow: isShallow });
    } else {
      // If we can't handle it via nextRouter, don't preventDefault (let browser handle)
      // BUT if it was explicitly marked as shallow or client-nav, we should handle it
      if (link.dataset.shallow === 'true' || link.dataset.clientNavigation === 'true') {
        event.preventDefault();
        this.navigate(href, { shallow: isShallow });
      }
    }
  }

  /**
   * Navigate to a new URL (client-side)
   */
  async navigate(url, options = {}) {
    if (this.isNavigating) {
      console.warn('[Router] Navigation already in progress');
      return;
    }

    const shallow = options.shallow ?? false;

    // If not shallow and we have a Next.js router, use it!
    if (!shallow) {
      if (this.nextRouter) {
        console.log('[Router] Deep navigation via Next.js:', url);
        this.nextRouter.push(url, { scroll: options.scroll ?? true });
        return;
      } else {
        // Fallback for deep navigation if Next.js router isn't injected yet
        console.log('[Router] Deep navigation via window.location:', url);
        window.location.href = url;
        return;
      }
    }

    this.isNavigating = true;
    this.previousRoute = this.currentRoute;
    this.currentRoute = this.parseURL(url);

    try {
      // Add to navigation stack
      this.navigationStack.push({
        route: this.currentRoute,
        timestamp: Date.now(),
      });

      // Emit navigation start event
      this.emit('navigation-start', { route: this.currentRoute });

      // Push state to history
      const state = {
        scrollPosition: window.scrollY || 0,
        timestamp: Date.now(),
      };

      window.history.pushState(state, '', this.currentRoute.fullPath);

      // Emit route change event
      this.emit('route-change', {
        route: this.currentRoute,
        state,
        isPop: false,
        shallow: options.shallow ?? true, // shallow routing by default
      });

      // Emit navigation end event
      this.emit('navigation-end', { route: this.currentRoute });
    } catch (err) {
      console.error('[Router] Navigation error:', err);
      this.emit('navigation-error', { error: err });
    } finally {
      this.isNavigating = false;
    }
  }

  /**
   * Parse URL string into route object
   */
  parseURL(urlString) {
    const url = new URL(urlString, window.location.origin);

    return {
      pathname: url.pathname,
      search: Object.fromEntries(url.searchParams),
      hash: url.hash,
      fullPath: url.href,
      timestamp: Date.now(),
    };
  }

  /**
   * Register event listener
   */
  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event).push(callback);

    // Return unsubscribe function
    return () => {
      const callbacks = this.listeners.get(event);
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }
    };
  }

  /**
   * Emit event to all listeners
   */
  emit(event, data) {
    if (!this.listeners.has(event)) return;

    this.listeners.get(event).forEach(callback => {
      try {
        callback(data);
      } catch (err) {
        console.error(`[Router] Event listener error for ${event}:`, err);
      }
    });
  }

  /**
   * Get current route
   */
  getCurrentRoute() {
    return this.currentRoute;
  }

  /**
   * Get previous route
   */
  getPreviousRoute() {
    return this.previousRoute;
  }

  /**
   * Check if pathname matches pattern
   */
  matchPath(pattern, pathname = this.currentRoute.pathname) {
    // Simple glob-like pattern matching
    const regexPattern = pattern
      .replace(/\[\.\.\..*?\]/, '.*')      // [...slug] → .*
      .replace(/\[\.\.\./g, '')             // Remove [...
      .replace(/\]/g, '')                   // Remove ]
      .replace(/\//g, '\\/')                // Escape slashes
      .replace(/\*/g, '.*');                // * → .*

    return new RegExp(`^${regexPattern}$`).test(pathname);
  }

  /**
   * Extract route parameters from pathname
   */
  getParams(pattern, pathname = this.currentRoute.pathname) {
    // Extract named segments from pattern like /anime/[id] → { id: "123" }
    const patternSegments = pattern.split('/').filter(Boolean);
    const pathSegments = pathname.split('/').filter(Boolean);

    const params = {};

    patternSegments.forEach((segment, index) => {
      if (segment.startsWith('[') && segment.endsWith(']')) {
        const isCatchAll = segment.includes('...');
        const paramName = segment.replace(/[\[\]\.]/g, '');

        if (isCatchAll) {
          params[paramName] = pathSegments.slice(index);
        } else {
          params[paramName] = pathSegments[index];
        }
      }
    });

    return params;
  }
}

/**
 * Create singleton router instance
 */
let routerInstance = null;

export function getRouter() {
  if (typeof window === 'undefined') return null;
  if (!routerInstance) {
    routerInstance = new ClientRouter();
  }
  return routerInstance;
}

/**
 * React Hook for using router
 */
export function useClientRouter() {
  const router = getRouter();
  const [route, setRoute] = useState(router?.getCurrentRoute() || null);
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    if (!router) return;

    const unsubRouteChange = router.on('route-change', (data) => {
      setRoute(data.route);
    });

    const unsubNavStart = router.on('navigation-start', () => {
      setIsNavigating(true);
    });

    const unsubNavEnd = router.on('navigation-end', () => {
      setIsNavigating(false);
    });

    return () => {
      unsubRouteChange();
      unsubNavStart();
      unsubNavEnd();
    };
  }, [router]);

  return {
    route,
    navigate: (url, opts) => router?.navigate(url, opts),
    matchPath: (pattern) => router?.matchPath(pattern),
    getParams: (pattern) => router?.getParams(pattern),
    isNavigating,
  };
}

export default getRouter;
