"use client"
import { Fragment, useEffect, useRef, useState } from "react";
import { Combobox, Dialog, Transition } from "@headlessui/react";
import Image from "next/image";
import Link from 'next/link'
import UseDebounce from "@/utils/UseDebounce";
import { useRouter } from 'next/navigation';
import { useSettings, useTitle, useSearchbar } from '@/lib/store';
import { cacheSearchResults, getSearchResultsCache } from '@/lib/cacheManager';
import { filterContentList } from '@/lib/contentFilter';
import { fetchDirectSearchPage } from '@/lib/browserAnilist';
import { useStore } from 'zustand';
import HindiBadge from '@/components/HindiBadge';
import { useHindiLookup } from '@/components/providers/HindiAvailabilityProvider';
import { buildHindiLookupFromDataset, findHindiMatch, lookupHasHindi } from '@/lib/hindiAvailability';
import { Virtuoso } from 'react-virtuoso';

import { executeSearch, normalizeAniflixResults, resolveMalIdToAnilistId } from '@/lib/searchService';
import VoiceSearch from './VoiceSearch';

function Search() {
    const router = useRouter();
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const Isopen = useStore(useSearchbar, (state) => state.Isopen);
    const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
    const [query, setQuery] = useState("");
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(false);
    const debouncedSearch = UseDebounce(query, 300);
    const { lookup: hindiLookup } = useHindiLookup();

    let focusInput = useRef(null);
    const searchRequestRef = useRef(0);

    async function performSearch(queryValue, requestId) {
        if (!queryValue) {
            if (searchRequestRef.current === requestId) {
                setData([]);
                setLoading(false);
            }
            return;
        }

        try {
            // Fetch from the combined search service (FMA + Aniflix)
            const [primaryResults, aniflixResponse] = await Promise.all([
                executeSearch(queryValue),
                fetch(`/api/aniflix/search?q=${encodeURIComponent(queryValue)}`).then(r => r.ok ? r.json() : { results: [] })
            ]);
            
            if (searchRequestRef.current !== requestId) return;

            // Normalize results
            const normalizedPrimary = primaryResults.map(item => {
                const match = findHindiMatch(hindiLookup, {
                    id: item.anilistId,
                    malId: item.malId,
                    title: {
                        romaji: item.jname || item.title,
                        english: item.title,
                    }
                });
                return {
                    ...item,
                    hindi: Boolean(match),
                    aniflixAid: match?.aid ? Number(match.aid) : null
                };
            });
            const normalizedAniflix = normalizeAniflixResults(aniflixResponse?.results || []);
            
            // Deduplicate and Merge
            const seenAnilistIds = new Set();
            const seenAids = new Set();
            const merged = [];

            // 1. Process Primary
            normalizedPrimary.forEach(item => {
                if (item.anilistId) seenAnilistIds.add(String(item.anilistId));
                if (item.aniflixAid) seenAids.add(String(item.aniflixAid));
                merged.push(item);
            });

            // 2. Process Aniflix (Capture exclusives like Legend of Hanuman)
            normalizedAniflix.forEach(item => {
                const isDuplicate = (item.anilistId && seenAnilistIds.has(String(item.anilistId))) || 
                                   (item.aniflixAid && seenAids.has(String(item.aniflixAid)));
                if (!isDuplicate) {
                    merged.push(item);
                }
            });
            
            // Filter adult content if needed
            const filtered = filterContentList(merged, hideAdultContent);

            setData(filtered);
            setLoading(false);
        } catch (error) {
            console.error('Search failed:', error);
            if (searchRequestRef.current === requestId) {
                setData([]);
                setLoading(false);
            }
        }
    }

    const handleResultClick = async (e, item) => {
        if (!item.anilistId && item.source === 'jikan' && item.malId) {
            e.preventDefault();
            setLoading(true);
            const resolvedId = await resolveMalIdToAnilistId(item.malId);
            useSearchbar.setState({ Isopen: false });
            if (resolvedId) {
                router.push(`/anime/info/${resolvedId}`);
            }
        } else {
            useSearchbar.setState({ Isopen: false });
        }
    };

    useEffect(() => {
        const queryValue = String(debouncedSearch || '').trim();
        const requestId = ++searchRequestRef.current;
        
        // Clear state before new search to avoid stale cards
        setData([]);
        
        if (!queryValue) {
            setLoading(false);
            return;
        }

        setLoading(true);
        performSearch(queryValue, requestId);

        return () => {
            // This ensures that even if the component is unmounted or debouncedSearch changes,
            // we don't apply results from an old request.
            if (searchRequestRef.current === requestId) {
                searchRequestRef.current++;
            }
        };
    }, [debouncedSearch, hideAdultContent, hindiLookup]);


    function closeModal() {
        useSearchbar.setState({ Isopen: false });
    }

    return (
        <Transition appear show={Isopen} as={Fragment}>
            <Dialog
                as="div"
                className="relative z-[99999]"
                initialFocus={focusInput}
                onClose={closeModal}
            >
                <Transition.Child
                    as={Fragment}
                    enter="ease-out duration-300"
                    enterFrom="opacity-0"
                    enterTo="opacity-100"
                    leave="ease-in duration-200"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0"
                >
                    <div className="fixed inset-0 bg-black/40 backdrop-blur-md" />
                </Transition.Child>

                <div className="fixed inset-0 overflow-y-auto" data-lenis-prevent data-lenis-prevent-wheel data-lenis-prevent-touch>
                    <div className="flex min-h-full items-start justify-center p-4 pt-8 text-center sm:p-6 sm:pt-10">
                        <Transition.Child
                            as={Fragment}
                            enter="ease-out duration-200"
                            enterFrom="opacity-0 scale-95"
                            enterTo="opacity-100 scale-100"
                            leave="ease-in duration-100"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-95"
                        >
                            <Dialog.Panel className="flex max-h-[calc(100dvh-6rem)] w-full max-w-2xl transform flex-col text-left transition-all sm:p-4">
                                <Combobox
                                    as="div"
                                    className="relative mx-auto flex w-full max-w-[600px] min-h-0 flex-col rounded-[24px] bg-black/15 backdrop-blur-[40px] border border-white/10 shadow-[0_32px_64px_-16px_rgba(0,0,0,0.6)] overflow-hidden"
                                    onChange={() => {
                                        useSearchbar.setState({ Isopen: false });
                                        setData(null);
                                        setQuery("");
                                    }}
                                >
                                    {/* Header / Quick Access */}
                                    <div className="flex justify-between py-2.5 px-4 border-b border-white/[0.08]">
                                        <div className="flex items-center gap-2">
                                            <p className="text-[10px] opacity-40 uppercase tracking-[0.15em] font-bold">Quick Access</p>
                                            <div className="flex items-center gap-1.5">
                                                <div className="bg-white/5 text-white/80 text-[10px] font-bold px-1.5 py-0.5 rounded border border-white/10">CTRL</div>
                                                <span className="text-white/20 text-xs">+</span>
                                                <div className="bg-white/5 text-white/80 text-[10px] font-bold px-1.5 py-0.5 rounded border border-white/10">S</div>
                                            </div>
                                        </div>
                                        <div className="bg-white/5 text-white/60 text-[9px] font-bold px-2 py-1 rounded-md border border-white/10 uppercase tracking-widest">Anime</div>
                                    </div>

                                    {/* Search Input Area */}
                                    <div className="flex items-center text-base font-medium relative group">
                                        <div className="pl-5 text-white/30 group-focus-within:text-white/60 transition-colors">
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                <circle cx="11" cy="11" r="8"></circle>
                                                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                            </svg>
                                        </div>
                                        <Combobox.Input
                                            ref={focusInput}
                                            className="p-5 text-white w-full bg-transparent border-0 outline-none placeholder:text-white/20 text-[15px]"
                                            placeholder="Search your favorite anime..."
                                            onChange={(event) => setQuery(event.target.value)}
                                            onKeyDown={(event) => {
                                                if (event.key === "Enter") {
                                                    useSearchbar.setState({ Isopen: false });
                                                    router.push(`/anime/catalog?search=${encodeURIComponent(event.target.value)}`);
                                                    setData(null);
                                                    setQuery("");
                                                }
                                            }}
                                            autoComplete="off"
                                        />
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 z-50">
                                            <VoiceSearch
                                                onResult={(text) => {
                                                    if (focusInput.current) {
                                                        focusInput.current.value = text;
                                                    }
                                                    setQuery(text);
                                                }}
                                            />
                                        </div>
                                    </div>

                                    {/* Options Area */}
                                    <Combobox.Options
                                         static
                                         data-lenis-prevent
                                         className="flex min-h-0 max-h-[min(50dvh,28rem)] flex-1 flex-col overflow-y-auto overscroll-contain border-t border-white/[0.08]"
                                     >
                                         {!loading ? (
                                             <Fragment>
                                                 {data?.length > 0
                                                     ? data?.map((item, index) => {
                                                         const id = item.anilistId || (item.aniflixAid ? `a${item.aniflixAid}` : `idx-${index}`);
                                                         const href = item.anilistId 
                                                             ? `/anime/info/${item.anilistId}` 
                                                             : `/a/${item.aniflixAid}`;
                                                         
                                                         const title = item.title;
                                                         const poster = item.poster;
                                                         const episodes = item.episodes;
                                                         const score = item.score;
                                                         const format = item.type;
                                                         const year = item.year;
                                                         const status = item.status;
                                                         const isHindi = item.hindi;

                                                         return (
                                                             <Combobox.Option
                                                                 key={id}
                                                                 value={id}
                                                                 className={({ active }) =>
                                                                     `relative flex items-center gap-4 py-3 px-5 border-b border-white/5 transition-colors ${active ? "bg-white/5 cursor-pointer" : ""
                                                                     }`
                                                                 }>
                                                                 {isHindi && <HindiBadge variant="glass" className="bottom-2 right-4 tracking-[0.1em]" />}
                                                                 <Link href={href || "#"} onClick={(e) => handleResultClick(e, item)} className="shrink-0">
                                                                 <div className="relative shrink-0 overflow-hidden rounded-md shadow-lg group-hover:scale-105 transition-transform">
                                                                     {poster ? (
                                                                         <Image
                                                                             src={poster}
                                                                             alt={title || 'Anime cover'}
                                                                             width={52}
                                                                             height={72}
                                                                             className="rounded-md object-cover"
                                                                             sizes="(max-width: 768px) 52px, 52px"
                                                                             unoptimized // API posters might be external
                                                                             referrerPolicy="no-referrer"
                                                                         />
                                                                     ) : (
                                                                         <div className="w-[52px] h-[72px] rounded-md bg-white/5 border border-white/10 flex items-center justify-center text-white/20 text-xs">?</div>
                                                                     )}
                                                                 </div>
                                                                 </Link>
                                                                 <Link href={href || "#"} onClick={(e) => handleResultClick(e, item)} className="min-w-0 flex-1">
                                                                     <div className="flex flex-col overflow-hidden min-w-0">
                                                                         <p className="font-bold text-white/90 truncate text-sm">
                                                                             {title}
                                                                         </p>
                                                                         <div className="flex items-center gap-2 mt-1">
                                                                             <span className="text-[10px] uppercase font-bold text-white/40 tracking-wider bg-white/5 px-1.5 py-0.5 rounded border border-white/5">{format || "TV"}</span>
                                                                             <span className="text-[10px] text-white/30">•</span>
                                                                             <span className="text-[10px] font-medium text-white/50 uppercase tracking-tighter">{status}</span>
                                                                         </div>
                                                                         <div className="flex items-center gap-3 mt-1.5 text-white/40 text-[11px] font-medium">
                                                                             <span className="flex items-center gap-1">
                                                                                 <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 text-yellow-500/80" viewBox="0 0 24 24" fill="currentColor"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                                                                                 {score || "0"}
                                                                             </span>
                                                                             <span className="text-white/20">|</span>
                                                                             <span>{episodes ? `${episodes} EP` : "? EP"}</span>
                                                                             {year && <><span className="text-white/20">|</span><span>{year}</span></>}
                                                                         </div>
                                                                     </div>
                                                                 </Link>
                                                             </Combobox.Option>
                                                         );
                                                     })
                                                     :
                                                     (query !== '' &&
                                                         <p className="flex items-center justify-center py-4 gap-1">
                                                             No results found.
                                                         </p>
                                                     )}
                                                {data?.length > 0 && (
                                                    <Link href={`/anime/catalog?search=${encodeURIComponent(query)}`}>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                useSearchbar.setState({ Isopen: false });
                                                                setQuery("");
                                                            }}
                                                            className="z-[5] mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 py-4 text-sm font-bold text-white/80 backdrop-blur-xl transition duration-300 ease-in-out hover:bg-white/10">
                                                            View All Results
                                                        </button>
                                                    </Link>
                                                )}
                                            </Fragment>
                                        ) : (
                                            query !== "" &&
                                            <div className="flex flex-col items-center justify-center py-12 gap-3 text-white/30">
                                                <div className="w-8 h-8 border-2 border-white/10 border-t-white/40 rounded-full animate-spin" />
                                                <span className="text-xs font-bold uppercase tracking-widest">Searching...</span>
                                            </div>
                                        )}
                                    </Combobox.Options>
                                </Combobox>
                            </Dialog.Panel>
                        </Transition.Child>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}

export default Search;
