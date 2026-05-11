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

import { searchAnime, normalizeSearchResults, normalizeAniflixResults } from '@/lib/searchService';

function Search() {
    const router = useRouter();
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const Isopen = useStore(useSearchbar, (state) => state.Isopen);
    const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
    const [query, setQuery] = useState("");
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(false);
    const debouncedSearch = UseDebounce(query, 400);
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
            const { fma, aniflix } = await searchAnime(queryValue);
            
            if (searchRequestRef.current !== requestId) return;

            // Normalize results
            const normalizedFma = normalizeSearchResults(fma, hindiLookup, queryValue);
            const normalizedAniflix = normalizeAniflixResults(aniflix);
            
            // Deduplicate and Merge
            const seenAnilistIds = new Set();
            const seenAids = new Set();
            const merged = [];

            // 1. Process FMA (AniList prioritized)
            normalizedFma.forEach(item => {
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
                    <div className="fixed inset-0 bg-black/90" />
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
                            <Dialog.Panel className="flex max-h-[calc(100dvh-4rem)] w-full max-w-2xl transform flex-col overflow-hidden text-left transition-all">
                                <Combobox
                                    as="div"
                                    className="relative mx-auto flex max-w-[600px] min-h-0 flex-col rounded-lg shadow-2xl"
                                    onChange={() => {
                                        useSearchbar.setState({ Isopen: false });
                                        setData(null);
                                        setQuery("");
                                    }}
                                >
                                    <div className="flex justify-between py-1">
                                        <div className="flex items-center px-2 gap-2">
                                            <p className="my-1">For quick access :</p>
                                            <div className="bg-[#1a1a1f] text-white text-xs font-bold px-2 py-1 rounded-md">CTRL</div>
                                            <span>+</span>
                                            <div className="bg-[#1a1a1f] text-white text-xs font-bold px-2 py-1 rounded-md">S</div>
                                        </div>
                                        <div className="mx-1 bg-[#1a1a1f] text-xs font-bold px-2 py-1 rounded-lg flex items-center justify-center">Anime</div>
                                    </div>
                                    <div className="flex items-center text-base font-medium rounded-lg bg-[#1a1a1f]">
                                        <Combobox.Input
                                            ref={focusInput}
                                            className="p-4 text-white w-full bg-transparent border-0 outline-none"
                                            placeholder="Search Anime..."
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
                                    </div>
                                    <Combobox.Options
                                         static
                                         data-lenis-prevent
                                         data-lenis-prevent-wheel
                                         data-lenis-prevent-touch
                                         className="mt-2 flex min-h-0 max-h-[min(50dvh,28rem)] flex-1 flex-col overflow-y-auto overscroll-contain rounded-xl bg-[#1a1a1f] scrollbar-thin scrollbar-thumb-primary scrollbar-thumb-rounded"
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
                                                                     `relative flex items-center gap-3 py-[8px] px-5 border-b border-solid border-gray-800  ${active ? "bg-black/20 cursor-pointer" : ""
                                                                     }`
                                                                 }>
                                                                 {isHindi && <HindiBadge variant="glass" className="bottom-2 right-4 tracking-[0.1em]" />}
                                                                 <Link href={href} onClick={() => { useSearchbar.setState({ Isopen: false }) }} className="shrink-0">
                                                                 <div className="relative shrink-0 overflow-hidden rounded">
                                                                     {poster ? (
                                                                         <Image
                                                                             src={poster}
                                                                             alt={title || 'Anime cover'}
                                                                             width={52}
                                                                             height={70}
                                                                             className="rounded object-cover"
                                                                             unoptimized // API posters might be external
                                                                             referrerPolicy="no-referrer"
                                                                         />
                                                                     ) : (
                                                                         <div className="w-[52px] h-[70px] rounded bg-[#2a2a2f] flex items-center justify-center text-white/30 text-xs">?</div>
                                                                     )}
                                                                 </div>
                                                                 </Link>
                                                                 <Link href={href} onClick={() => { useSearchbar.setState({ Isopen: false }) }} className="min-w-0 flex-1">
                                                                     <div className="flex flex-col overflow-hidden min-w-0">
                                                                         <p className="anime-title line-clamp-2 text-sm leading-snug pr-8">
                                                                             {title}
                                                                         </p>
                                                                         <span className="my-1 text-xs text-gray-400">Episodes - {episodes || "?"}</span>
                                                                         <div className="flex items-center text-gray-400 text-xs">
                                                                             <span className="flex gap-1">
                                                                                 <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 mt-[1px]" viewBox="0 0 1664 1600"><path fill="currentColor" d="M1664 615q0 22-26 48l-363 354l86 500q1 7 1 20q0 21-10.5 35.5T1321 1587q-19 0-40-12l-449-236l-449 236q-22 12-40 12q-21 0-31.5-14.5T301 1537q0-6 2-20l86-500L25 663Q0 636 0 615q0-37 56-46l502-73L783 41q19-41 49-41t49 41l225 455l502 73q56 9 56 46" /></svg>
                                                                                 {score || "0"}
                                                                             </span>
                                                                             <span className='mx-1 mb-[5px]'>.</span>
                                                                             <span>{format || "Na"}</span>
                                                                             {year && <><span className='mx-1 mb-[5px]'>.</span><span>{year}</span></>}
                                                                             <span className='mx-1 mb-[5px]'>.</span>
                                                                             <span>{status}</span>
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
                                                            className="z-[5] flex w-full cursor-pointer items-center justify-center gap-2 border-none bg-primary py-4 text-base text-white shadow-[0_12px_30px_-16px_rgba(var(--primary-color),0.7)] transition duration-300 ease-in-out hover:brightness-110">
                                                            View More Results
                                                        </button>
                                                    </Link>
                                                )}
                                            </Fragment>
                                        ) : (
                                            query !== "" &&
                                            <div className="flex items-center justify-center py-4">
                                                Loading...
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
