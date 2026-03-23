"use client"
import React, { useEffect, useState, useRef } from 'react'
import Image from 'next/image'
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion'
import { useRouter } from 'next-nprogress-bar'
import { getWatchHistory } from '@/lib/EpHistoryfunctions'
import { useAuth } from '@/components/providers/AuthContext'
import { useTransition } from '@/components/providers/TransitionContext'
import { Play, ChevronRight, X } from 'lucide-react'
import { buildWatchUrl, normalizeWatchType } from '@/utils/watchUrl'
import { useSettings } from '@/lib/store'
import { filterContentList } from '@/lib/contentFilter'

const MobileContinueWatchingToast = () => {
    const [history, setHistory] = useState([])
    const [isVisible, setIsVisible] = useState(false)
    const [currentIndex, setCurrentIndex] = useState(0)
    const [direction, setDirection] = useState(0)
    const [isExpanding, setIsExpanding] = useState(false)
    const { user, userProfile } = useAuth()
    const hideAdultContent = useSettings((state) => state.settings?.hideAdultContent ?? false)
    const router = useRouter()
    const { triggerTransition } = useTransition()
    const toastRef = useRef(null)
    const bannerRef = useRef(null)

    // Motion values for swipe gestures
    const x = useMotionValue(0)
    const y = useMotionValue(0)
    const dragOpacity = useTransform(y, [0, 150], [1, 0])

    useEffect(() => {
        const fetchData = async () => {
            if (typeof window === 'undefined') return

            let data = []
            const identifier = userProfile?.username || user?.displayName

            if (identifier) {
                const rawHistory = await getWatchHistory(identifier)
                if (rawHistory?.length > 0) {
                    data = rawHistory.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                        .reduce((acc, curr) => {
                            if (curr.epId !== null && !acc.find(item => item.aniId === curr.aniId)) {
                                acc.push(curr)
                            }
                            return acc
                        }, [])
                }
            } else {
                const localData = JSON.parse(localStorage.getItem('vidstack_settings'))
                if (localData) {
                    data = Object.keys(localData).map(key => localData[key])
                        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                }
            }

            if (data.length > 0) {
                setHistory(filterContentList(data, hideAdultContent).slice(0, 5))
                setTimeout(() => setIsVisible(true), 1500)
            }
        }

        fetchData()
    }, [user, userProfile, hideAdultContent])

    const handleNavigate = (anime) => {
        if (isExpanding) return
        setIsExpanding(true)

        const id = anime.aniId || anime.id
        const watchType = normalizeWatchType(anime?.subtype)
        const url = buildWatchUrl({
          animeId: id,
          episodeNumber: anime?.epNum || anime?.epnum,
          type: watchType,
          server: watchType === 'hindi' ? anime?.provider : null,
          episodeId: anime?.epId || null,
        })
        const image = anime?.image || ''
        const title = `${anime?.aniTitle} • EP ${anime?.epNum || anime?.epnum}`

        // Use the banner element's rect as transition origin so the overlay
        // expands from exactly the banner's position
        const el = bannerRef.current ?? toastRef.current
        const rect = el?.getBoundingClientRect() ?? null

        triggerTransition({ rect, image, title, url })
        setIsVisible(false)
          router.push(url, { scroll: true })
        setTimeout(() => setIsExpanding(false), 600)
    }

    const onDragEnd = (event, info) => {
        if (isExpanding) return
        if (info.offset.y > 100) {
            setIsVisible(false)
        } else if (info.offset.y < -100) {
            handleNavigate(history[currentIndex])
        } else if (info.offset.x > 50 && currentIndex > 0) {
            setDirection(-1)
            setCurrentIndex(prev => prev - 1)
        } else if (info.offset.x < -50 && currentIndex < history.length - 1) {
            setDirection(1)
            setCurrentIndex(prev => prev + 1)
        }
    }

    if (history.length === 0) return null

    const variants = {
        enter: (dir) => ({ x: dir > 0 ? 300 : -300, opacity: 0 }),
        center: { zIndex: 1, x: 0, opacity: 1 },
        exit: (dir) => ({ zIndex: 0, x: dir < 0 ? 300 : -300, opacity: 0 })
    }

    const currentAnime = history[currentIndex]

    return (
        <AnimatePresence mode='wait'>
            {isVisible && (
                <motion.div
                    ref={toastRef}
                    initial={{ y: 200, opacity: 0 }}
                    animate={
                        isExpanding
                            ? {
                                // Only fade out the toast wrapper itself —
                                // the overlay (HeroPlayerTransitionOverlay) handles the visual expansion
                                opacity: 0,
                                transition: { duration: 0.22, ease: "easeIn" }
                              }
                            : { y: 0, opacity: 1 }
                    }
                    exit={{ y: 200, opacity: 0, transition: { duration: 0.25 } }}
                    transition={{ type: "spring", damping: 25, stiffness: 200 }}
                    style={{ y, opacity: isExpanding ? undefined : dragOpacity, originX: 0.5, originY: 1 }}
                    drag={isExpanding ? false : true}
                    dragConstraints={{ left: 0, right: 0, top: -200, bottom: 200 }}
                    onDragEnd={onDragEnd}
                    onClick={() => handleNavigate(currentAnime)}
                    className="fixed bottom-20 left-3 right-3 z-[9999] md:hidden cursor-pointer"
                >
                    <div className="relative overflow-hidden bg-black/70 backdrop-blur-2xl border border-white/10 rounded-[2rem] shadow-[0_20px_60px_rgba(0,0,0,0.8)] flex items-stretch">

                        {/* Banner — fixed width, aspect ratio preserved. 
                            On tap the HeroOverlay expands from this rect → player area. */}
                        <div
                            ref={bannerRef}
                            className="relative flex-shrink-0 overflow-hidden rounded-l-[2rem]"
                            style={{ width: 110, aspectRatio: "16/9" }}
                        >
                            <Image
                                src={currentAnime?.image || ''}
                                alt={currentAnime?.aniTitle || ''}
                                fill
                                className="object-cover"
                                sizes="110px"
                            />
                            <div className="absolute inset-0 bg-gradient-to-r from-transparent to-black/40" />
                            {/* Play overlay on banner */}
                            <div className="absolute inset-0 flex items-center justify-center">
                                <motion.div
                                    className="bg-primary/90 rounded-full p-2"
                                    whileTap={{ scale: 0.82 }}
                                    animate={isExpanding ? { scale: 1.15 } : { scale: 1 }}
                                    transition={{ duration: 0.18 }}
                                >
                                    <Play className="w-4 h-4 text-white fill-white" />
                                </motion.div>
                            </div>
                        </div>

                        {/* Text area — slides per currentIndex */}
                        <div className="flex-1 min-w-0 relative overflow-hidden">
                            <AnimatePresence initial={false} custom={direction} mode="popLayout">
                                <motion.div
                                    key={currentIndex}
                                    custom={direction}
                                    variants={variants}
                                    initial="enter"
                                    animate="center"
                                    exit="exit"
                                    transition={{
                                        x: { type: "spring", stiffness: 300, damping: 30 },
                                        opacity: { duration: 0.2 }
                                    }}
                                    className="w-full flex flex-col justify-center gap-1.5 px-4 py-3"
                                >
                                    <div className="flex items-center gap-2">
                                        <span className="px-2 py-0.5 bg-primary/20 text-primary text-[10px] font-black rounded-md uppercase tracking-wider">
                                            EP {currentAnime?.epNum || currentAnime?.epnum}
                                        </span>
                                        <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">
                                            Resume
                                        </span>
                                    </div>
                                    <h4 className="text-[14px] font-black text-white truncate">
                                        {currentAnime?.aniTitle}
                                    </h4>

                                    {/* Progress bar or VU meter */}
                                    <div className="flex items-center gap-3">
                                        {currentAnime?.duration > 0 ? (
                                            <>
                                                <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                                                    <motion.div
                                                        className="h-full bg-primary shadow-[0_0_10px_rgba(var(--primary-color),0.5)]"
                                                        initial={{ width: 0 }}
                                                        animate={{ width: `${Math.min(100, (currentAnime.timeWatched / currentAnime.duration) * 100)}%` }}
                                                        transition={{ duration: 0.8, ease: "easeOut" }}
                                                    />
                                                </div>
                                                <span className="text-[10px] font-bold text-primary tabular-nums">
                                                    {Math.round(Math.min(100, (currentAnime.timeWatched / currentAnime.duration) * 100))}%
                                                </span>
                                            </>
                                        ) : (
                                            <div className="flex items-center gap-2">
                                                <div className="flex items-end gap-[3px] h-4">
                                                    {[0, 0.1, 0.2, 0.15].map((delay, i) => (
                                                        <motion.div
                                                            key={i}
                                                            animate={{ scaleY: [0.3, 1, 0.3] }}
                                                            transition={{ repeat: Infinity, duration: 0.7 + i * 0.1, delay, ease: "easeInOut" }}
                                                            className="w-[3px] bg-primary rounded-full origin-bottom"
                                                            style={{ height: 12 }}
                                                        />
                                                    ))}
                                                </div>
                                                <span className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em]">
                                                    Active
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </motion.div>
                            </AnimatePresence>
                        </div>

                        {/* Pagination dots */}
                        {history.length > 1 && (
                            <div className="flex flex-col justify-center gap-1.5 pr-3">
                                {history.map((_, idx) => (
                                    <motion.div
                                        key={idx}
                                        animate={{
                                            scale: idx === currentIndex ? 1.2 : 1,
                                            opacity: idx === currentIndex ? 1 : 0.3
                                        }}
                                        className={`w-1.5 h-1.5 rounded-full ${idx === currentIndex ? 'bg-primary' : 'bg-white'}`}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Close button */}
                    <button
                        onClick={(e) => { e.stopPropagation(); setIsVisible(false) }}
                        className="absolute -top-2 -right-2 z-10"
                    >
                        <div className="bg-white/10 backdrop-blur-md rounded-full p-1.5 border border-white/10">
                            <X className="w-3 h-3 text-white/60" />
                        </div>
                    </button>

                    {/* Swipe hint */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 1.2 }}
                        className="flex justify-center items-center gap-2 mt-3"
                    >
                        <motion.div animate={{ y: [0, -3, 0] }} transition={{ repeat: Infinity, duration: 1.8 }}>
                            <ChevronRight className="w-3 h-3 text-white/30 rotate-[-90deg]" />
                        </motion.div>
                        <span className="text-[9px] text-white/30 uppercase tracking-[0.3em] font-black">
                            Swipe up to play · tap to continue
                        </span>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}

export default MobileContinueWatchingToast
