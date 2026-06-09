"use client";
import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence } from 'framer-motion';
import { MotionDiv } from '@/utils/MotionDiv';
import { useAuth } from '@/components/providers/AuthContext';
import Image from 'next/image';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';
import { X, Mail, User, Lock, ArrowRight } from 'lucide-react';
import { create } from 'zustand';
import ImageWithFallback from '@/components/ImageWithFallback';
import { useSearchParams } from 'next/navigation';
import BrandSpinner from './BrandSpinner';

export const useAuthModal = create((set) => ({
    isOpen: false,
    openAuthModal: () => set({ isOpen: true }),
    closeAuthModal: () => set({ isOpen: false }),
}));

const animePosters = [
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21459-RoPwgrZ32gM3.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1535-lawCwhzhi96X.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-bbBWj4pEFseh.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx20958-HuFJyr54Mmir.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-C6FPmWm59CyP.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-PEn1CTc93blC.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21087-UV2tu6exrfXz.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx11061-NpIIobuPNkih.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx20605-8dLsySB26gRo.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx127230-FlochcFsyoF4.png',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-gHSraOSa0nBG.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx105333-02NGkwPyC2L1.jpg',
];

export default function AuthModal() {
    const { isOpen, closeAuthModal } = useAuthModal();
    const authContext = useAuth();
    const { user, loading: authLoading } = authContext;
    const searchParams = useSearchParams();
    
    // Check multiple possible referral param names and localStorage
    const urlReferral = searchParams.get('referral') || searchParams.get('ref');
    const [referralCode, setReferralCode] = useState(null);
    
    useEffect(() => {
        // Priority: URL param > localStorage
        if (urlReferral) {
            setReferralCode(urlReferral);
            if (typeof window !== 'undefined') {
                localStorage.setItem('referralCode', urlReferral);
            }
        } else if (typeof window !== 'undefined') {
            const storedReferral = localStorage.getItem('referralCode');
            if (storedReferral) {
                setReferralCode(storedReferral);
            }
        }
    }, [urlReferral]);

    const [activeTab, setActiveTab] = useState('email');
    const [isSignUp, setIsSignUp] = useState(false);
    const [loading, setLoading] = useState(false);

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [username, setUsername] = useState('');

    const [displayedPosters, setDisplayedPosters] = useState([]);

    useEffect(() => {
        if (isOpen) {
            const shuffled = [...animePosters].sort(() => {
                const rand = typeof crypto !== 'undefined' && crypto.getRandomValues
                    ? crypto.getRandomValues(new Uint32Array(1))[0] / (0xffffffff + 1)
                    : (Date.now() % 1000) / 1000;
                return 0.5 - rand;
            });
            setDisplayedPosters(shuffled.slice(0, 8));
        }
    }, [isOpen]);

    useEffect(() => {
        if (user && isOpen) {
            closeAuthModal();
        }
    }, [user, isOpen, closeAuthModal]);

    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [isOpen]);

    const resetForm = () => {
        setEmail('');
        setPassword('');
        setUsername('');
    };

    const handleClose = () => {
        resetForm();
        closeAuthModal();
    };
    
    const clearReferralCode = () => {
        if (typeof window !== 'undefined') {
            localStorage.removeItem('referralCode');
        }
        setReferralCode(null);
    };

    const handleEmailSubmit = async (e) => {
        e.preventDefault();
        if (!authContext.signInWithEmail || !authContext.signUpWithEmail) {
            toast.error('Authentication not ready. Please try again.');
            return;
        }

        setLoading(true);

        try {
            if (isSignUp) {
                if (!username.trim()) {
                    toast.error('Please enter a username');
                    setLoading(false);
                    return;
                }
                const result = await authContext.signUpWithEmail(email, password, username, referralCode);
                if (result.success) {
                    toast.success('Account created successfully!');
                    clearReferralCode();
                    handleClose();
                } else {
                    toast.error(result.error);
                }
            } else {
                const result = await authContext.signInWithEmail(email, password);
                if (result.success) {
                    toast.success('Welcome back!');
                    handleClose();
                } else {
                    toast.error(result.error);
                }
            }
        } catch (error) {
            toast.error(error.message);
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleSignIn = async () => {
        if (!authContext.signInWithGoogle) {
            toast.error('Authentication not ready. Please try again.');
            return;
        }

        setLoading(true);
        try {
            const result = await authContext.signInWithGoogle(referralCode);
            if (result.success) {
                toast.success('Signed in with Google!');
                clearReferralCode();
                handleClose();
            } else {
                toast.error(result.error);
            }
        } catch (error) {
            toast.error(error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <MotionDiv
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
                    onClick={handleClose}
                >
                    <div
                        className="absolute inset-0"
                        style={{
                            background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.95) 100%)',
                            backdropFilter: 'blur(12px)',
                            WebkitBackdropFilter: 'blur(12px)'
                        }}
                    />

                        <MotionDiv
                          initial={{ opacity: 0, scale: 0.9, y: 30 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.9, y: 30 }}
                          transition={{ type: "spring", damping: 30, stiffness: 350 }}
                          onClick={(e) => e.stopPropagation()}
                          className="relative w-full max-w-[1000px] flex flex-col md:flex-row overflow-hidden h-auto md:h-auto md:max-h-[90vh] rounded-[32px] border border-white/20 shadow-2xl bg-white/[0.03] backdrop-blur-2xl my-4"
                      >
                          {/* Desktop Visual Side - Bento Style */}
                          <div className="hidden md:flex w-[45%] relative overflow-hidden bg-black/20 border-r border-white/5">
                              <div className="absolute inset-0 grid grid-cols-6 grid-rows-6 gap-2 p-4 opacity-70">
                                  {/* Large Banner */}
                                  <div className="col-span-4 row-span-3 relative overflow-hidden rounded-2xl shadow-xl">
                                      <ImageWithFallback src={displayedPosters[0]} className="w-full h-full object-cover" />
                                  </div>
                                  {/* Tall Poster */}
                                  <div className="col-span-2 row-span-4 relative overflow-hidden rounded-2xl shadow-xl">
                                      <ImageWithFallback src={displayedPosters[1]} className="w-full h-full object-cover" />
                                  </div>
                                  {/* Small Tiles */}
                                  <div className="col-span-2 row-span-2 relative overflow-hidden rounded-2xl shadow-xl">
                                      <ImageWithFallback src={displayedPosters[2]} className="w-full h-full object-cover" />
                                  </div>
                                  <div className="col-span-2 row-span-3 relative overflow-hidden rounded-2xl shadow-xl">
                                      <ImageWithFallback src={displayedPosters[3]} className="w-full h-full object-cover" />
                                  </div>
                                  <div className="col-span-2 row-span-2 relative overflow-hidden rounded-2xl shadow-xl">
                                      <ImageWithFallback src={displayedPosters[4]} className="w-full h-full object-cover" />
                                  </div>
                                  <div className="col-span-2 row-span-1 relative overflow-hidden rounded-2xl shadow-xl">
                                      <ImageWithFallback src={displayedPosters[5]} className="w-full h-full object-cover" />
                                  </div>
                              </div>
                              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-black/40 pointer-events-none" />
                                <div className="absolute bottom-8 left-8 right-8 z-10">
                                    <Image
                                      src="/aniflix-logo.svg"
                                      alt="ANIFLIX"
                                      width={120}
                                      height={34}
                                      className="mb-2 w-full h-auto"
                                      priority
                                    />
                                    <p className="text-white/60 text-xs lg:text-sm leading-relaxed max-w-[280px]">
                                        Experience anime like never before. Track, watch, and share your journey.
                                    </p>
                                </div>

                          </div>
  
                          {/* Mobile Visual (Small banner) */}
                          <div className="md:hidden w-full h-28 relative overflow-hidden shrink-0">
                               <ImageWithFallback src={displayedPosters[0]} className="w-full h-full object-cover" />
                               <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-black/40 to-transparent" />
                                 <div className="absolute bottom-3 left-6">
                                    <Image
                                      src="/aniflix-logo.svg"
                                      alt="ANIFLIX"
                                      width={100}
                                      height={29}
                                      className="w-full h-auto"
                                      priority
                                    />
                                 </div>

                          </div>
  
                          {/* Form Side */}
                          <div className="flex-1 flex flex-col min-h-0 overflow-y-auto custom-scrollbar relative p-6 sm:p-10 lg:p-12">
                              <button
                                  onClick={handleClose}
                                  className="absolute top-5 right-5 p-2 rounded-full hover:bg-white/5 transition-colors text-white/40 hover:text-white z-20"
                              >
                                  <X size={20} />
                              </button>
  
                              <div className="mb-6 lg:mb-8">
                                  <h2 className="text-2xl lg:text-3xl font-bold text-white mb-1 lg:mb-2 Airin">
                                      {isSignUp ? 'Create Account' : 'Welcome Back'}
                                  </h2>
                                  <p className="text-white/50 text-xs lg:text-sm">
                                      {isSignUp ? 'Join thousands of anime fans' : 'Please enter your details to sign in'}
                                  </p>
                              </div>
  
                              {/* Prominent Google Sign In */}
                              <div className="mb-6">
                                <button
                                    onClick={handleGoogleSignIn}
                                    disabled={loading}
                                    className="w-full flex items-center justify-center gap-3 py-4 rounded-2xl font-bold text-black bg-white hover:bg-white/90 transition-all shadow-[0_0_30px_rgba(255,255,255,0.1)] group"
                                >
                                    <svg className="w-6 h-6" viewBox="0 0 24 24">
                                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                                    </svg>
                                    <span className="text-sm">Continue with Google</span>
                                    <ArrowRight size={18} className="ml-1 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                                </button>
                              </div>

                              <div className="relative mb-6 text-center">
                                  <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-white/10"></div></div>
                                  <span className="relative px-4 text-[10px] font-semibold text-white/30 bg-[#050505] uppercase tracking-widest">Or use email</span>
                              </div>
  
                              <form onSubmit={handleEmailSubmit} className="space-y-4 lg:space-y-5">
                                  {isSignUp && (
                                      <div className="space-y-1.5 lg:space-y-2">
                                          <label className="text-xs lg:text-sm font-medium text-white/60 ml-1">Username</label>
                                          <div className="relative group">
                                              <User className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#ef4444] transition-colors" size={18} />
                                              <input
                                                  type="text"
                                                  value={username}
                                                  onChange={(e) => setUsername(e.target.value)}
                                                  placeholder="Your name"
                                                  className="w-full bg-white/5 border border-white/10 rounded-2xl pl-11 lg:pl-12 pr-4 py-3.5 lg:py-4 text-white text-sm lg:text-base placeholder:text-white/20 outline-none focus:border-[#ef4444]/50 focus:bg-white/[0.08] transition-all"
                                              />
                                          </div>
                                      </div>
                                  )}
                                  <div className="space-y-1.5 lg:space-y-2">
                                      <label className="text-xs lg:text-sm font-medium text-white/60 ml-1">Email Address</label>
                                      <div className="relative group">
                                          <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#ef4444] transition-colors" size={18} />
                                          <input
                                              type="email"
                                              value={email}
                                              onChange={(e) => setEmail(e.target.value)}
                                              placeholder="example@mail.com"
                                              required
                                              className="w-full bg-white/5 border border-white/10 rounded-2xl pl-11 lg:pl-12 pr-4 py-3.5 lg:py-4 text-white text-sm lg:text-base placeholder:text-white/20 outline-none focus:border-[#ef4444]/50 focus:bg-white/[0.08] transition-all"
                                          />
                                      </div>
                                  </div>
                                  <div className="space-y-1.5 lg:space-y-2">
                                      <div className="flex justify-between items-center ml-1">
                                          <label className="text-xs lg:text-sm font-medium text-white/60">Password</label>
                                          {!isSignUp && <button type="button" className="text-[10px] lg:text-xs text-[#ef4444] hover:underline">Forgot?</button>}
                                      </div>
                                      <div className="relative group">
                                          <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#ef4444] transition-colors" size={18} />
                                          <input
                                              type="password"
                                              value={password}
                                              onChange={(e) => setPassword(e.target.value)}
                                              placeholder="••••••••"
                                              required
                                              minLength={6}
                                              className="w-full bg-white/5 border border-white/10 rounded-2xl pl-11 lg:pl-12 pr-4 py-3.5 lg:py-4 text-white text-sm lg:text-base placeholder:text-white/20 outline-none focus:border-[#ef4444]/50 focus:bg-white/[0.08] transition-all"
                                          />
                                      </div>
                                  </div>

                                  <button
                                      type="submit"
                                      disabled={loading}
                                      className="w-full bg-[#ef4444] text-white font-bold py-3.5 lg:py-4 rounded-2xl hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:hover:scale-100 flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(239,68,68,0.3)] mt-2"
                                  >
                                      {loading ? <BrandSpinner size={20} /> : (
                                          <>
                                              {isSignUp ? 'Create Account' : 'Sign In'}
                                              <ArrowRight size={18} />
                                          </>
                                      )}
                                  </button>
                              </form>
  
                                  <div className="mt-auto text-center border-t border-white/5 pt-4">
                                      <p className="text-white/40 text-[11px] lg:text-sm">
                                          {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                                          <button
                                              onClick={() => setIsSignUp(!isSignUp)}
                                              className="text-[#ef4444] font-bold hover:underline"
                                          >
                                              {isSignUp ? 'Sign In' : 'Sign Up Now'}
                                          </button>
                                      </p>
                                  </div>
                            </div>
                        </MotionDiv>
  
                </MotionDiv>
            )}
        </AnimatePresence>
    );
}

