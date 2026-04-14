import { getAppBaseUrl } from "@/lib/appIdentity";

export default function robots() {
    return {
      rules: {
        userAgent: '*',
        allow: '/',
        disallow: [ '/anime/', '/api/' ],
      },
      sitemap: `${getAppBaseUrl()}/sitemap.xml`,
    }
  }
