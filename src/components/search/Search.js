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

function Search() {
    const router = useRouter();
    const animetitle = useStore(useTitle, (state) => state.animetitle);
    const Isopen = useStore(useSearchbar, (state) => state.Isopen);
    const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);
    const [query, setQuery] = useState("");
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const debouncedSearch = UseDebounce(query, 500);
    const [nextPage, setNextPage] = useState(false);

    let focusInput = useRef(null);

    async function searchdata() {
        const queryValue = String(debouncedSearch || '').trim();
        if (!queryValue) {
            setData(null);
            setNextPage(false);
            return;
        }

        setLoading(true);
        const cacheKey = `${queryValue}::${hideAdultContent ? 'safe' : 'all'}`;
        const cached = await getSearchResultsCache(cacheKey);
        if (cached?.items) {
            setData(cached.items.length > 0 ? cached.items : null);
            setNextPage(Boolean(cached.nextPage));
            setLoading(false);
            return;
        }

        const workerUrl = process.env.NEXT_PUBLIC_API_WORKER_URL;
        const animeSearchApiUrl = workerUrl
            ? `${workerUrl}/api/anime/search?q=${encodeURIComponent(debouncedSearch)}`
            : `/api/anime/search?q=${encodeURIComponent(debouncedSearch)}`;
        const aniflixApiUrl = workerUrl ? `${workerUrl}/api/aniflix/search?q=${encodeURIComponent(debouncedSearch)}` : `/api/aniflix/search?q=${encodeURIComponent(debouncedSearch)}`;
        const [anilistRes, aniflixRes] = await Promise.all([
            fetch(animeSearchApiUrl).then(r => r.ok ? r.json() : null).catch(() => null),
            fetch(aniflixApiUrl).then(r => r.ok ? r.json() : null).catch(() => null),
        ]);

        let anilistItems = anilistRes?.media || [];
        let nextPageValue = anilistRes?.pageInfo?.hasNextPage || false;
        const usedFallback = anilistRes?.fallbackUsed === true;
        const aniflixItems = (aniflixRes?.results || []).map(item => ({
            ...item,
            _aniflixOnly: true,
        }));

        if (!anilistRes) {
            const directPage = await fetchDirectSearchPage({
                searchvalue: queryValue,
                currentPage: 1,
                hideAdultContent,
            });
            if (directPage?.media?.length) {
                anilistItems = directPage.media;
                nextPageValue = directPage.pageInfo?.hasNextPage || false;
            }
        }

        if (usedFallback) {
            const directPage = await fetchDirectSearchPage({
                searchvalue: queryValue,
                currentPage: 1,
                hideAdultContent,
            });

            if (directPage?.media?.length) {
                anilistItems = directPage.media;
                nextPageValue = directPage.pageInfo?.hasNextPage || false;
            } else {
                cacheSearchResults(cacheKey, { items: anilistItems, nextPage: nextPageValue }).catch(() => {});
                setData(anilistItems.length > 0 ? anilistItems : null);
                setNextPage(nextPageValue);
                setLoading(false);
                return;
            }
        }

        const normalizeTitle = (value) => String(value || '').toLowerCase().trim();
        const aniflixByAnilistId = new Map();
        const aniflixByTitle = new Map();
        aniflixItems.forEach((item) => {
            if (item.anilist_id) {
                aniflixByAnilistId.set(String(item.anilist_id), item);
            }
            const nameKey = normalizeTitle(item.name);
            const jnameKey = normalizeTitle(item.jname);
            if (nameKey) aniflixByTitle.set(nameKey, item);
            if (jnameKey) aniflixByTitle.set(jnameKey, item);
        });

        const matchedAids = new Set();
        const mergedAnilist = anilistItems.map((item) => {
            const idStr = String(item?.id || '');
            const titleKey = normalizeTitle(item?.title?.english || item?.title?.romaji || item?.title?.native);
            const match = aniflixByAnilistId.get(idStr) || (titleKey ? aniflixByTitle.get(titleKey) : null);
            if (match?.aid) {
                matchedAids.add(String(match.aid));
                return { ...item, _aniflixAid: match.aid };
            }
            return item;
        });

        const aniflixOnlyItems = aniflixItems.filter((item) => !matchedAids.has(String(item.aid)));

        // Merge: AniList first, then remaining aniflix-only items
        const combined = filterContentList([...mergedAnilist, ...aniflixOnlyItems], hideAdultContent);
        const hadSuccess = Boolean(anilistRes || aniflixRes);
        if (hadSuccess) {
            cacheSearchResults(cacheKey, { items: combined, nextPage: nextPageValue }).catch(() => {});
        }
        setData(combined.length > 0 ? combined : null);
        setNextPage(nextPageValue);
        setLoading(false);
    }

    useEffect(() => {
        if (debouncedSearch) {
            searchdata();
        }
    }, [debouncedSearch, hideAdultContent]);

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
                                                    ? data?.map((item) => {
                                                        const isAniflixOnly = item._aniflixOnly === true;
                                                        const isAniflixMatch = Boolean(item._aniflixAid);
                                                        const href = isAniflixMatch
                                                            ? `/anime/info/a${item._aniflixAid}`
                                                            : isAniflixOnly
                                                                ? `/anime/info/a${item.aid}`
                                                                : `/anime/info/${item.id}`;
                                                        const poster = isAniflixOnly
                                                            ? (item.poster || null)
                                                            : (item.image || item.coverImage?.large);
                                                        const title = isAniflixOnly
                                                            ? item.name
                                                            : (item.title?.[animetitle] || item.title?.romaji);
                                                        const episodes = isAniflixOnly
                                                            ? item.total_episodes
                                                            : (item?.episodes || item?.nextAiringEpisode?.episode - 1 || "?");
                                                        const score = isAniflixOnly
                                                            ? (item.imdb_rating ? (item.imdb_rating / 1).toFixed(1) : "0")
                                                            : (item.averageScore / 10 || "0");
                                                        const format = isAniflixOnly ? item.type : (item.format || item.type || "Na");
                                                        const year = isAniflixOnly ? null : item?.startDate?.year;
                                                        const status = isAniflixOnly ? item.status : item.status;
                                                        const itemKey = isAniflixMatch
                                                            ? `aniflix-match-${item._aniflixAid}`
                                                            : isAniflixOnly
                                                                ? `aniflix-${item.aid}`
                                                                : item.id;

                                                        return (
                                                            <Combobox.Option
                                                                key={itemKey}
                                                                value={itemKey}
                                                                className={({ active }) =>
                                                                    `flex items-center gap-3 py-[8px] px-5 border-b border-solid border-gray-800  ${active ? "bg-black/20 cursor-pointer" : ""
                                                                    }`
                                                                }>
                                                                <Link href={href} onClick={() => { useSearchbar.setState({ Isopen: false }) }}>
                                                                <div className="shrink-0">
                                                                    {poster ? (
                                                                        <Image
                                                                            src={poster}
                                                                            alt={title || 'Anime cover'}
                                                                            width={52}
                                                                            height={70}
                                                                            className="rounded"
                                                                        />
                                                                    ) : (
                                                                        <div className="w-[52px] h-[70px] rounded bg-[#2a2a2f] flex items-center justify-center text-white/30 text-xs">?</div>
                                                                    )}
                                                                </div>
                                                                </Link>
                                                                <Link href={href} onClick={() => { useSearchbar.setState({ Isopen: false }) }}>
                                                                    <div className="flex flex-col overflow-hidden">
                                                                        <p className="line-clamp-2 text-base flex items-center gap-2">
                                                                            {title}
                                                                            {(isAniflixOnly || isAniflixMatch) && (
                                                                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-400 border border-orange-500/30 shrink-0">Hindi</span>
                                                                            )}
                                                                        </p>
                                                                        <span className="my-1 text-xs text-gray-400">Episodes - {episodes || "?"}</span>
                                                                        <div className="flex items-center text-gray-400 text-xs">
                                                                            <span className="flex gap-1">
                                                                                <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3 mt-[1px]" viewBox="0 0 1664 1600"><path fill="currentColor" d="M1664 615q0 22-26 48l-363 354l86 500q1 7 1 20q0 21-10.5 35.5T1321 1587q-19 0-40-12l-449-236l-449 236q-22 12-40 12q-21 0-31.5-14.5T301 1537q0-6 2-20l86-500L25 663Q0 636 0 615q0-37 56-46l502-73L783 41q19-41 49-41t49 41l225 455l502 73q56 9 56 46" /></svg>
                                                                                {score}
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
                                                {data && nextPage && (
                                                    <Link href={`/anime/catalog?search=${encodeURIComponent(query)}`}>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                useSearchbar.setState({ Isopen: false });
                                                                setQuery("");
                                                            }}
                                                            className="z-[5] flex w-full cursor-pointer items-center justify-center gap-2 border-none bg-primary py-4 text-base text-white shadow-[0_12px_30px_-16px_rgba(var(--primary-color),0.7)] transition duration-300 ease-in-out hover:brightness-110">
                                                            View Results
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
