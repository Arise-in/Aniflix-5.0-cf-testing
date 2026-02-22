"use server";

import { getLoadBalancedServer, recordServerRequest, getServers } from "@/utils/serverConfig";

async function fetchWithLoadBalancing(url, serverName) {
    const startTime = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
        const resp = await fetch(url, { 
            cache: 'no-store',
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        const responseTime = Date.now() - startTime;
        
        if (!resp.ok) {
            recordServerRequest(serverName, responseTime, false);
            return { success: false, data: null, responseTime };
        }
        
        const jsonResponse = await resp.json();
        const success = jsonResponse?.data?.sources?.length > 0;
        recordServerRequest(serverName, responseTime, success);
        
        return { success, data: jsonResponse, responseTime };
    } catch (error) {
        clearTimeout(timeoutId);
        const responseTime = Date.now() - startTime;
        recordServerRequest(serverName, responseTime, false);
        console.error(`[FetchWithLB] Error for ${serverName}:`, error.message);
        return { success: false, data: null, responseTime };
    }
}

export async function getZoroSources(episodeId, category = 'dub', server = 'hd-2', apiServerUrl) {
    let selectedServer;
    let baseUrl;
    
    if (apiServerUrl) {
        baseUrl = apiServerUrl;
        const servers = getServers();
        selectedServer = servers.find(s => s.url === apiServerUrl) || { name: 'custom', url: apiServerUrl };
    } else {
        selectedServer = getLoadBalancedServer();
        baseUrl = selectedServer.url;
    }
    
    const url = `${baseUrl}/api/v2/hianime/episode/sources?animeEpisodeId=${episodeId}&server=${server}&category=${category}`;
    
    const result = await fetchWithLoadBalancing(url, selectedServer.name);
    
    if (result.success && result.data?.data) {
        const { data } = result.data;
        
        if (data.sources) {
            data.sources = data.sources.map(source => ({
                ...source,
                url: `${process.env.NEXT_PUBLIC_PROXY_URI}${encodeURIComponent(source.url)}`
            }));
        }
        
        return data;
    }
    
    if (!apiServerUrl) {
        const servers = getServers();
        const remainingServers = servers.filter(s => s.name !== selectedServer.name);
        
        for (const fallbackServer of remainingServers) {
            const fallbackUrl = `${fallbackServer.url}/api/v2/hianime/episode/sources?animeEpisodeId=${episodeId}&server=${server}&category=${category}`;
            
            const fallbackResult = await fetchWithLoadBalancing(fallbackUrl, fallbackServer.name);
            
            if (fallbackResult.success && fallbackResult.data?.data) {
                const { data } = fallbackResult.data;
                
                if (data.sources) {
                    data.sources = data.sources.map(source => ({
                        ...source,
                        url: `${process.env.NEXT_PUBLIC_PROXY_URI}${encodeURIComponent(source.url)}`
                    }));
                }
                
                return data;
            }
        }
    }
    
    console.error(`[ZORO SOURCE FAILED] All servers failed for episode: ${episodeId}`);
    return null;
}

export async function getAnimeSources(id, provider, epid, epnum, subtype, server, apiServerUrl) {
    try {
        return await getZoroSources(epid, subtype, server, apiServerUrl);
    } catch (error) {
        console.error("Error in getAnimeSources:", error);
        return null;
    }
}
