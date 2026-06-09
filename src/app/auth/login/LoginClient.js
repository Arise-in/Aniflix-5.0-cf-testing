"use client";
import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { toast } from 'sonner';
import Link from 'next/link';
import { Mail, User, Lock, ArrowRight, ChevronLeft } from 'lucide-react';
import { MotionDiv } from '@/utils/MotionDiv';
import ImageWithFallback from '@/components/ImageWithFallback';
import Image from 'next/image';
import BrandBufferLoader from '@/components/BrandBufferLoader';
import BrandSpinner from '@/components/BrandSpinner';

const animePosters = [
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21459-RoPwgrZ32gM3.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1535-lawCwhzhi96X.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-bbBWj4pEFseh.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx20958-HuFJyr54Mmir.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-C6FPmWm59CyP.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-PEn1CTc93blC.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21087-UV2tu6exrfXz.jpg',
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx11061-NpIIobuPNkih.jpg',
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const referralCode = searchParams.get('ref');
  
  const authContext = useAuth();
  const { user, loading: authLoading } = authContext;
  
  const [activeTab, setActiveTab] = useState('email');
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [usernameAvailable, setUsernameAvailable] = useState(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (username.length >= 3 && isSignUp) {
        setCheckingUsername(true);
        const available = await firestoreService.isUsernameAvailable(username);
        setUsernameAvailable(available);
        setCheckingUsername(false);
      } else {
        setUsernameAvailable(null);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [username, isSignUp]);

  const [posters, setPosters] = useState([]);
  const [referrerInfo, setReferrerInfo] = useState(null);
  const [validatingReferral, setValidatingReferral] = useState(false);

  useEffect(() => {
    const array = [...animePosters];
    for (let i = array.length - 1; i > 0; i--) {
      const randomBuffer = new Uint32Array(1);
      window.crypto.getRandomValues(randomBuffer);
      const j = randomBuffer[0] % (i + 1);
      [array[i], array[j]] = [array[j], array[i]];
    }
    setPosters(array);
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      router.push('/');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    const validateReferral = async () => {
      if (referralCode) {
        if (typeof window !== 'undefined') {
          localStorage.setItem('referralCode', referralCode);
        }
        setValidatingReferral(true);
        try {
          const result = await firestoreService.validateReferralCode(referralCode);
          if (result.valid) {
            setReferrerInfo(result.referrer);
          } else {
            setReferrerInfo(null);
          }
        } catch (error) {
          console.error('Error validating referral:', error);
          setReferrerInfo(null);
        } finally {
          setValidatingReferral(false);
        }
      }
    };
    validateReferral();
  }, [referralCode]);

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
        if (usernameAvailable === false) {
          toast.error('Username is already taken');
          setLoading(false);
          return;
        }
        const result = await authContext.signUpWithEmail(email, password, username, name, referralCode);
          if (result.success) {
            toast.success('Account created successfully!');
            if (typeof window !== 'undefined') {
              localStorage.removeItem('referralCode');
            }
            router.push('/');
          } else {
          toast.error(result.error);
        }
      } else {
        const result = await authContext.signInWithEmail(email, password);
        if (result.success) {
          toast.success('Welcome back!');
          router.push('/');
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
          if (result.redirected) {
            return;
          }
          toast.success('Signed in with Google!');
          if (typeof window !== 'undefined') {
            localStorage.removeItem('referralCode');
          }
          router.push('/');
        } else {
        toast.error(result.error);
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return <BrandBufferLoader label="Checking session" />;
  }

  return (
    <div className="min-h-screen bg-[#050505] flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-20">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-[#ef4444] rounded-full blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-[#f8b133] rounded-full blur-[120px]" />
      </div>

            <MotionDiv 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-[1000px] flex flex-col md:flex-row bg-white/[0.03] backdrop-blur-2xl rounded-[32px] md:rounded-[40px] border border-white/20 shadow-2xl overflow-hidden h-auto md:h-[min(800px,85vh)] max-h-[95vh] my-4 mx-auto"
            >
            <div className="hidden md:flex w-[42%] relative overflow-hidden bg-black/20 border-r border-white/5 p-8 flex-col justify-between">
               <div className="absolute inset-0 grid grid-cols-6 grid-rows-6 gap-3 p-8 opacity-70">
                  <div className="col-span-4 row-span-3 relative rounded-3xl overflow-hidden shadow-2xl">
                      <ImageWithFallback src={posters[0]} className="w-full h-full object-cover" />
                  </div>
                  <div className="col-span-2 row-span-4 relative rounded-3xl overflow-hidden shadow-2xl">
                      <ImageWithFallback src={posters[1]} className="w-full h-full object-cover" />
                  </div>
                  <div className="col-span-2 row-span-2 relative rounded-3xl overflow-hidden shadow-2xl">
                      <ImageWithFallback src={posters[2]} className="w-full h-full object-cover" />
                  </div>
                  <div className="col-span-2 row-span-3 relative rounded-3xl overflow-hidden shadow-2xl">
                      <ImageWithFallback src={posters[3]} className="w-full h-full object-cover" />
                  </div>
                  <div className="col-span-2 row-span-2 relative rounded-3xl overflow-hidden shadow-2xl">
                      <ImageWithFallback src={posters[4]} className="w-full h-full object-cover" />
                  </div>
                  <div className="col-span-2 row-span-1 relative rounded-3xl overflow-hidden shadow-2xl">
                      <ImageWithFallback src={posters[5]} className="w-full h-full object-cover" />
                  </div>
               </div>
               <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
               <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-black/40 pointer-events-none" />
               
               <Link href="/" className="relative z-10 flex items-center gap-2 text-white/60 hover:text-white transition-colors group text-sm">
                  <ChevronLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                  Back to Home
               </Link>
    
                 <div className="relative z-10">
                    <Image
                      src="/aniflix-logo.svg"
                      alt="ANIFLIX"
                      width={260}
                      height={74}
                      className="mb-3 w-full h-auto"
                      priority
                    />
                    <p className="text-white/60 text-sm lg:text-base leading-relaxed max-w-[240px]">
                      Experience anime like never before. Track, watch, and share your journey.
                    </p>
                 </div>
            </div>
  
            <div className="md:hidden w-full h-32 relative overflow-hidden shrink-0">
                 <ImageWithFallback src={posters[0]} className="w-full h-full object-cover" />
                 <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-black/20 to-transparent" />
                 <Link href="/" className="absolute top-4 left-6 p-2 rounded-full bg-black/20 backdrop-blur-md text-white">
                    <ChevronLeft size={20} />
                 </Link>
                 <div className="absolute bottom-4 left-8">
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
  
            <div className="flex-1 p-6 sm:p-8 lg:p-10 flex flex-col overflow-y-auto custom-scrollbar min-h-0">
              <div className="mb-6 lg:mb-8">
                  <h2 className="text-2xl lg:text-3xl font-bold text-white mb-1 lg:mb-2">
                      {isSignUp ? 'Create Account' : 'Welcome Back'}
                  </h2>
                  <p className="text-white/50 text-sm lg:text-base">
                      {isSignUp ? 'Join Aniflix and start tracking' : 'Sign in to access your library'}
                  </p>
              </div>
  
              {referralCode && (
                  <div className="bg-[#ef4444]/10 border border-[#96daf0]/20 rounded-2xl p-3 lg:p-4 mb-6">
                    {validatingReferral ? (
                      <div className="flex items-center gap-3">
                        <BrandSpinner size={16} />
                        <p className="text-xs lg:text-sm text-[#96daf0]">Validating referral...</p>
                      </div>
                    ) : referrerInfo ? (
                      <div className="flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
                        <p className="text-xs lg:text-sm text-[#96daf0]">
                          Invited by <span className="font-bold text-white">{referrerInfo.username}</span>
                        </p>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-yellow-400" />
                        <p className="text-xs lg:text-sm text-yellow-400">
                          Invalid referral code
                        </p>
                      </div>
                    )}
                  </div>
                )}
  
              {/* Prominent Google Sign In */}
              <div className="mb-6">
                <button
                    onClick={handleGoogleSignIn}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-3 py-4 lg:py-5 rounded-2xl font-bold text-black bg-white hover:bg-white/90 transition-all shadow-[0_0_30px_rgba(255,255,255,0.1)] group"
                >
                    <svg className="w-6 h-6" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                    <span className="text-sm lg:text-base">Continue with Google</span>
                    <ArrowRight size={18} className="ml-1 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                </button>
              </div>

              <div className="relative mb-6 text-center">
                  <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-white/10"></div></div>
                  <span className="relative px-4 text-[10px] lg:text-xs font-semibold text-white/30 bg-[#050505] uppercase tracking-widest">Or use email</span>
              </div>
  
              {activeTab === 'email' && (
                    <form onSubmit={handleEmailSubmit} className="space-y-4 lg:space-y-5">
                        {isSignUp && (
                            <>
                                <div className="space-y-1.5 lg:space-y-2">
                                    <label className="text-xs lg:text-sm font-medium text-white/60 ml-1">Full Name</label>
                                    <div className="relative group">
                                        <User className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#96daf0] transition-colors" size={18} />
                                        <input
                                            type="text"
                                            value={name}
                                            onChange={(e) => setName(e.target.value)}
                                            placeholder="Your full name"
                                            className="w-full bg-white/5 border border-white/10 rounded-2xl pl-11 lg:pl-12 pr-4 py-3.5 lg:py-4 text-white text-sm lg:text-base placeholder:text-white/20 outline-none focus:border-[#96daf0]/50 transition-all"
                                        />
                                    </div>
                                </div>
                                <div className="space-y-1.5 lg:space-y-2">
                                    <label className="text-xs lg:text-sm font-medium text-white/60 ml-1">Username</label>
                                    <div className="relative group">
                                        <User className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#96daf0] transition-colors" size={18} />
                                        <input
                                            type="text"
                                            value={username}
                                            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                                            placeholder="hello_world"
                                            className="w-full bg-white/5 border border-white/10 rounded-2xl pl-11 lg:pl-12 pr-4 py-3.5 lg:py-4 text-white text-sm lg:text-base placeholder:text-white/20 outline-none focus:border-[#96daf0]/50 transition-all"
                                        />
                                        {checkingUsername && (
                                            <div className="absolute right-4 top-1/2 -translate-y-1/2">
                                                <BrandSpinner size={16} />
                                            </div>
                                        )}
                                    </div>
                                    {username.length >= 3 && usernameAvailable !== null && (
                                        <p className={`text-[10px] ml-2 ${usernameAvailable ? 'text-green-400' : 'text-red-400'}`}>
                                            {usernameAvailable ? 'Username is available' : 'Username is already taken'}
                                        </p>
                                    )}
                                </div>
                            </>
                        )}

                      <div className="space-y-1.5 lg:space-y-2">
                          <label className="text-xs lg:text-sm font-medium text-white/60 ml-1">Email Address</label>
                          <div className="relative group">
                              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#96daf0] transition-colors" size={18} />
                              <input
                                  type="email"
                                  value={email}
                                  onChange={(e) => setEmail(e.target.value)}
                                  placeholder="example@mail.com"
                                  required
                                  className="w-full bg-white/5 border border-white/10 rounded-2xl pl-11 lg:pl-12 pr-4 py-3.5 lg:py-4 text-white text-sm lg:text-base placeholder:text-white/20 outline-none focus:border-[#96daf0]/50 transition-all"
                              />
                          </div>
                      </div>
                      <div className="space-y-1.5 lg:space-y-2">
                          <div className="flex justify-between items-center ml-1">
                              <label className="text-xs lg:text-sm font-medium text-white/60">Password</label>
                          </div>
                          <div className="relative group">
                              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#96daf0] transition-colors" size={18} />
                              <input
                                  type="password"
                                  value={password}
                                  onChange={(e) => setPassword(e.target.value)}
                                  placeholder="••••••••"
                                  required
                                  minLength={6}
                                  className="w-full bg-white/5 border border-white/10 rounded-2xl pl-11 lg:pl-12 pr-4 py-3.5 lg:py-4 text-white text-sm lg:text-base placeholder:text-white/20 outline-none focus:border-[#96daf0]/50 transition-all"
                              />
                          </div>
                      </div>
  
                      <button
                          type="submit"
                          disabled={loading}
                          className="w-full bg-[#ef4444] text-white font-bold py-3.5 lg:py-4 rounded-2xl hover:scale-[1.01] active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(239,68,68,0.3)] mt-2 lg:mt-4"
                      >
                          {loading ? <BrandSpinner size={20} /> : (
                              <>
                                  {isSignUp ? 'Create Account' : 'Sign In'}
                                  <ArrowRight size={20} />
                              </>
                          )}
                      </button>
                  </form>
              )}
  
              <div className="mt-auto pt-4 lg:pt-6 text-center border-t border-white/5">
                  <p className="text-white/40 text-xs lg:text-sm">
                      {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                      <button
                          onClick={() => setIsSignUp(!isSignUp)}
                          className="text-[#96daf0] font-bold hover:underline"
                      >
                          {isSignUp ? 'Sign In' : 'Sign Up Now'}
                      </button>
                  </p>
              </div>
            </div>
          </MotionDiv>
      </div>
  );
}

export default function LoginClient() {
  return (
    <Suspense fallback={
      <BrandBufferLoader label="Loading sign in" />
    }>
      <LoginForm />
    </Suspense>
  );
}

