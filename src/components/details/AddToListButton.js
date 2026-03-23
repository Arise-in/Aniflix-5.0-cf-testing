"use client";
import React, { useState, useEffect } from 'react';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { toast } from 'sonner';
import Link from 'next/link';

export function AddToListButton({ animeId, animeData, variant = 'default' }) {
  const { user } = useAuth();
  const [inWatchlist, setInWatchlist] = useState(false);
  const [inFavorites, setInFavorites] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showMenu, setShowMenu] = useState(false);

  useEffect(() => {
    const checkStatus = async () => {
      if (user && animeId) {
        const [watchlistStatus, favoritesStatus] = await Promise.all([
          firestoreService.isInWatchlist(user.uid, animeId),
          firestoreService.isInFavorites(user.uid, animeId)
        ]);
        setInWatchlist(watchlistStatus);
        setInFavorites(favoritesStatus);
      }
    };
    checkStatus();
  }, [user, animeId]);

  const handleWatchlistToggle = async () => {
    if (!user) {
      toast.error('Please sign in to add to watchlist');
      return;
    }
    
    setLoading(true);
    try {
      if (inWatchlist) {
        await firestoreService.removeFromWatchlist(user.uid, animeId);
        setInWatchlist(false);
        toast.success('Removed from watchlist');
      } else {
        await firestoreService.addToWatchlist(user.uid, animeId, {
          title: animeData?.title?.english || animeData?.title?.romaji || animeData?.title,
          coverImage: animeData?.coverImage?.extraLarge || animeData?.coverImage?.large || animeData?.coverImage,
          genres: animeData?.genres || [],
          isAdult: Boolean(animeData?.isAdult),
        });
        setInWatchlist(true);
        toast.success('Added to watchlist');
      }
    } catch (error) {
      toast.error('Failed to update watchlist');
    } finally {
      setLoading(false);
      setShowMenu(false);
    }
  };

  const handleFavoritesToggle = async () => {
    if (!user) {
      toast.error('Please sign in to add to favorites');
      return;
    }
    
    setLoading(true);
    try {
      if (inFavorites) {
        await firestoreService.removeFromFavorites(user.uid, animeId);
        setInFavorites(false);
        toast.success('Removed from favorites');
      } else {
        await firestoreService.addToFavorites(user.uid, animeId, {
          title: animeData?.title?.english || animeData?.title?.romaji || animeData?.title,
          coverImage: animeData?.coverImage?.extraLarge || animeData?.coverImage?.large || animeData?.coverImage,
          genres: animeData?.genres || [],
          isAdult: Boolean(animeData?.isAdult),
        });
        setInFavorites(true);
        toast.success('Added to favorites');
      }
    } catch (error) {
      toast.error('Failed to update favorites');
    } finally {
      setLoading(false);
      setShowMenu(false);
    }
  };

    if (!user) {
      return (
        <button
          onClick={() => openAuthModal()}
          className={`flex items-center gap-2 ${
            variant === 'compact' 
              ? 'p-2 bg-[#2a2a2a] rounded-lg text-white hover:bg-[#3a3a3a]'
              : 'px-4 py-2 bg-white text-black rounded-lg font-medium hover:bg-gray-200'
          } transition-colors`}
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {variant !== 'compact' && <span>Add to List</span>}
        </button>
      );
    }


  if (variant === 'compact') {
    return (
      <div className="relative">
        <button
          onClick={() => setShowMenu(!showMenu)}
          disabled={loading}
          className="p-2 bg-[#2a2a2a] rounded-lg text-white hover:bg-[#3a3a3a] transition-colors disabled:opacity-50"
        >
          {loading ? (
            <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
          ) : (
            <svg className="w-5 h-5" fill={inWatchlist || inFavorites ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
            </svg>
          )}
        </button>

        {showMenu && (
          <div className="absolute right-0 top-full mt-2 bg-[#1a1a1a] border border-[#2a2a2a] rounded-lg shadow-xl z-50 w-48">
              <button
                onClick={handleWatchlistToggle}
                className="w-full flex items-center gap-2 px-4 py-3 text-left text-sm hover:bg-[#2a2a2a] transition-colors"
              >
                <svg className="w-4 h-4" fill={inWatchlist ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                <span className={inWatchlist ? 'text-[#ef4444]' : 'text-white'}>
                  {inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
                </span>
              </button>
              <button
                onClick={handleFavoritesToggle}
                className="w-full flex items-center gap-2 px-4 py-3 text-left text-sm hover:bg-[#2a2a2a] transition-colors"
              >
                <svg className="w-4 h-4" fill={inFavorites ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
                <span className={inFavorites ? 'text-[#ef4444]' : 'text-white'}>
                  {inFavorites ? 'In Favorites' : 'Add to Favorites'}
                </span>
              </button>

          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <button
        onClick={handleWatchlistToggle}
        disabled={loading}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 ${
          inWatchlist 
            ? 'bg-green-600 text-white hover:bg-green-700' 
            : 'bg-white text-black hover:bg-gray-200'
        }`}
      >
        <svg className="w-5 h-5" fill={inWatchlist ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        {inWatchlist ? 'In Watchlist' : 'Watchlist'}
      </button>

      <button
        onClick={handleFavoritesToggle}
        disabled={loading}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 ${
          inFavorites 
            ? 'bg-red-600 text-white hover:bg-red-700' 
            : 'bg-[#2a2a2a] text-white hover:bg-[#3a3a3a]'
        }`}
      >
        <svg className="w-5 h-5" fill={inFavorites ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
        </svg>
        {inFavorites ? 'Favorited' : 'Favorite'}
      </button>
    </div>
  );
}

