import type { RouterConfig } from '@nuxt/schema'

/**
 * Invite links carry the token in the fragment: `/join#<invitation>:<token>`.
 * vue-router's default scroll behaviour feeds that fragment to a CSS selector
 * and warns on every `/join` load ("The selector #… is invalid"), so resolve it
 * as an element id instead and stay quiet when there is nothing to scroll to.
 */
export default <RouterConfig>{
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    if (!to.hash) return { top: 0 }

    const element = document.getElementById(decodeURIComponent(to.hash.slice(1)))
    return element ? { el: element, top: 0 } : {}
  }
}
