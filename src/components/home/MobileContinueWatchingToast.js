"use client"
import React, { useEffect, useState, useRef } from 'react'
import Image from 'next/image'
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion'
import { useRouter } from 'next-nprogress-bar'
import { getWatchHistory } from '@/lib/EpHistoryfunctions'
import { useAuth } from '@/components/providers/AuthContext'
import { Play, ChevronRight, X } from 'lucide-react'

const MobileContinueWatchingToast = () => {
    const [history, setHistory] = useState([])
    const [isVisible, setIsVisible] = useState(false)
    const [currentIndex, setCurrentIndex] = useState(0)
    const [direction, setDirection] = useState(0)
    const [isExpanding, setIsExpanding] = useState(false)
    const { user, userProfile } = useAuth()
    const router = useRouter()

    // Motion values for swipe gestures
    const x = useMotionValue(0)
    const y = useMotionValue(0)
    
    // Transform vertical drag to opacity for dismiss
    const opacity = useTransform(y, [0, 150], [1, 0])
    const scaleValue = useTransform(y, [0, -150], [1, 1.2])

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
                setHistory(data.slice(0, 5)) // Show top 5
                setTimeout(() => setIsVisible(true), 1500)
            }
        }

        fetchData()
    }, [user, userProfile])

    const handleNavigate = (anime) => {
        if (isExpanding) return
        setIsExpanding(true)
        
        const id = anime.aniId || anime.id;
        const url = `/anime/watch/${id}/${anime?.epNum || anime?.epnum}?host=${anime?.provider}&type=${anime.subtype}`
        
        // Trigger a smooth "expand and load" feel
        setTimeout(() => {
            router.push(url)
            setTimeout(() => {
                setIsVisible(false)
                setIsExpanding(false)
            }, 1000)
        }, 400)
    }

    const onDragEnd = (event, info) => {
        if (isExpanding) return
        // Swipe down to dismiss
        if (info.offset.y > 100) {
            setIsVisible(false)
        }
        // Swipe up to play
        else if (info.offset.y < -100) {
            handleNavigate(history[currentIndex])
        }
        // Horizontal swipe for next/prev
        else if (info.offset.x > 50 && currentIndex > 0) {
            setDirection(-1)
            setCurrentIndex(prev => prev - 1)
        }
        else if (info.offset.x < -50 && currentIndex < history.length - 1) {
            setDirection(1)
            setCurrentIndex(prev => prev + 1)
        }
    }

    if (history.length === 0) return null

    const variants = {
        enter: (direction) => ({
            x: direction > 0 ? 300 : -300,
            opacity: 0
        }),
        center: {
            zIndex: 1,
            x: 0,
            opacity: 1
        },
        exit: (direction) => ({
            zIndex: 0,
            x: direction < 0 ? 300 : -300,
            opacity: 0
        })
    }

    return (
        <AnimatePresence mode='wait'>
            {isVisible && (
                    <motion.div
                        initial={{ y: 200, opacity: 0 }}
                          animate={isExpanding ? { 
                            scale: 1.3, 
                            y: -100, 
                            opacity: 0,
                            filter: 'blur(20px)',
                            transition: { duration: 0.6, ease: "circIn" }
                        } : { y: 0, opacity: 1 }}
                        exit={{ y: 200, opacity: 0 }}
                        transition={{ type: "spring", damping: 25, stiffness: 200 }}
                        style={{ y, opacity, scale: scaleValue }}
                        drag
                        dragConstraints={{ left: 0, right: 0, top: -200, bottom: 200 }}
                        onDragEnd={onDragEnd}
                        onClick={() => handleNavigate(history[currentIndex])}
                        className="fixed bottom-16 left-4 right-4 z-[9999] md:hidden cursor-pointer"

                    >
                    <div className="relative overflow-hidden bg-black/60 backdrop-blur-2xl border border-white/10 rounded-[2.5rem] shadow-[0_20px_50px_rgba(0,0,0,0.8)] p-1 flex items-center">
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
                                className="w-full flex items-center gap-4 p-3"
                            >
                                {/* Anime Image */}
                                <div className="relative w-28 aspect-video rounded-2xl overflow-hidden flex-shrink-0 shadow-2xl border border-white/10">
                                    <Image 
                                        src={history[currentIndex]?.image || ''} 
                                        alt={history[currentIndex]?.aniTitle}
                                        fill
                                        className="object-cover"
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="bg-primary/90 p-2 rounded-full scale-90">
                                            <Play className="w-5 h-5 text-white fill-white" />
                                        </div>
                                    </div>
                                </div>

                                {/* Info */}
                                <div className="flex-1 min-w-0 py-1">
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="px-2 py-0.5 bg-primary/20 text-primary text-[10px] font-black rounded-md uppercase tracking-wider">
                                            EP {history[currentIndex]?.epNum || history[currentIndex]?.epnum}
                                        </span>
                                        <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">
                                            Resume
                                        </span>
                                    </div>
                                    <h4 className="text-[15px] font-black text-white truncate pr-4">
                                        {history[currentIndex]?.aniTitle}
                                    </h4>
                                    
                                    {/* Progress */}
                                    <div className="mt-3 flex items-center gap-3">
                                        {history[currentIndex].duration > 0 ? (
                                            <>
                                                <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                                                    <motion.div 
                                                        className="h-full bg-primary shadow-[0_0_10px_rgba(var(--primary-color),0.5)]"
                                                        initial={{ width: 0 }}
                                                        animate={{ width: `${(history[currentIndex].timeWatched / history[currentIndex].duration) * 100}%` }}
                                                    />
                                                </div>
                                                <span className="text-[10px] font-bold text-primary tabular-nums">
                                                    {Math.round((history[currentIndex].timeWatched / history[currentIndex].duration) * 100)}%
                                                </span>
                                            </>
                                        ) : (
                                            <div className="flex items-center gap-2">
                                                <div className="flex items-center gap-[3px] h-3">
                                                    <motion.div animate={{ height: [4, 10, 4] }} transition={{ repeat: Infinity, duration: 0.6, ease: "easeInOut" }} className="w-[3px] bg-primary rounded-full" />
                                                    <motion.div animate={{ height: [6, 12, 6] }} transition={{ repeat: Infinity, duration: 0.5, delay: 0.1, ease: "easeInOut" }} className="w-[3px] bg-primary rounded-full" />
                                                    <motion.div animate={{ height: [4, 10, 4] }} transition={{ repeat: Infinity, duration: 0.7, delay: 0.2, ease: "easeInOut" }} className="w-[3px] bg-primary rounded-full" />
                                                </div>
                                                <span className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em]">
                                                    Active Session
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </motion.div>
                        </AnimatePresence>

                        {/* Pagination Dots */}
                        {history.length > 1 && (
                            <div className="absolute right-6 top-1/2 -translate-y-1/2 flex flex-col gap-1.5">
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
                        
                        <button 
                            onClick={(e) => { e.stopPropagation(); setIsVisible(false); }}
                            className="absolute -top-1 -right-1 p-2"
                        >
                            <div className="bg-white/10 backdrop-blur-md rounded-full p-1 border border-white/10">
                                <X className="w-3 h-3 text-white/60" />
                            </div>
                        </button>
                    </div>

                    {/* Hint */}
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 1 }}
                        className="flex flex-col items-center mt-4 gap-2"
                    >
                        <div className="flex items-center gap-3">
                            <motion.div animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 2 }}>
                                <ChevronRight className="w-3 h-3 text-white/40 rotate-[-90deg]" />
                            </motion.div>
                            <span className="text-[9px] text-white/40 uppercase tracking-[0.3em] font-black">
                                Swipe up to play
                            </span>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}

export default MobileContinueWatchingToast
