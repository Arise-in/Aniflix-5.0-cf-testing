"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

import styles from '../../styles/SegmentedControl.module.css';
import Animecards from '../CardComponent/Animecards';
import SectionHeading from './SectionHeading';
import TopUpcomingSection from './TopUpcomingSection';
import VerticalList from './VerticalList';
import { usePerf, useSettings } from '@/lib/store';
import { useStore } from 'zustand';
import { fetchDirectHomeSections, isFallbackAniListCollection } from '@/lib/browserAnilist';

function LoadingShell() {
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="h-[260px] rounded-[24px]  bg-white/[0.03] skel" />
      ))}
    </div>
  );
}

function EmptyState({ message }) {
  return (
    <div className="mt-4 rounded-[24px]  bg-white/[0.03] px-5 py-10 text-center text-sm text-white/60">
      {message}
    </div>
  );
}

const SegmentedAnimeSection = ({ trending, popular, upcoming, top100, seasonal, hindiIds }) => {
  const [activeSegment, setActiveSegment] = useState('trending');
  const [popularData, setPopularData] = useState(popular || []);
  const [upcomingData, setUpcomingData] = useState(upcoming || []);
  const [topRatedData, setTopRatedData] = useState({
    top100: top100 || [],
    seasonal: seasonal || [],
  });
  const [remoteHindiIds, setRemoteHindiIds] = useState([]);
  const [loadingSegment, setLoadingSegment] = useState('');
  const [segmentErrors, setSegmentErrors] = useState({});
  const requestedSegmentsRef = useRef(new Set());
  const browserSectionPromiseRef = useRef(null);
  const perf = usePerf((state) => ({
    motionEnabled: state.motionEnabled,
    motionDurationFactor: state.motionDurationFactor,
  }));
  const hideAdultContent = useStore(useSettings, (state) => state.settings?.hideAdultContent ?? false);

  useEffect(() => {
    setPopularData(popular || []);
  }, [popular]);

  useEffect(() => {
    setUpcomingData(upcoming || []);
  }, [upcoming]);

  useEffect(() => {
    setTopRatedData({
      top100: top100 || [],
      seasonal: seasonal || [],
    });
  }, [seasonal, top100]);

  const loadBrowserSections = useCallback(async () => {
    if (!browserSectionPromiseRef.current) {
      browserSectionPromiseRef.current = fetchDirectHomeSections({ hideAdultContent });
    }

    const data = await browserSectionPromiseRef.current;
    if (!data) {
      browserSectionPromiseRef.current = null;
    }

    return data;
  }, [hideAdultContent]);

  const mergedHindiIds = useMemo(
    () => Array.from(new Set([...(hindiIds || []), ...remoteHindiIds])),
    [hindiIds, remoteHindiIds],
  );

  const fetchSegmentData = useCallback(async (segment, signal) => {
    let routeName = '';
    if (segment === 'popular') routeName = 'popular';
    if (segment === 'topRated') routeName = 'top-rated';
    if (segment === 'upcoming') routeName = 'upcoming';
    if (!routeName) return;

    requestedSegmentsRef.current.add(segment);
    setLoadingSegment(segment);
    setSegmentErrors((prev) => ({ ...prev, [segment]: '' }));

    try {
      const response = await fetch(`/api/home/section?name=${routeName}`, {
        cache: 'force-cache',
        signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const json = await response.json();
      const payload = json?.data || {};

      const shouldUseBrowserData =
        (segment === 'popular' && (!Array.isArray(payload.popular) || payload.popular.length === 0 || isFallbackAniListCollection(payload.popular))) ||
        (segment === 'topRated' && (
          (!Array.isArray(payload.top100) || payload.top100.length === 0 || isFallbackAniListCollection(payload.top100)) &&
          (!Array.isArray(payload.seasonal) || payload.seasonal.length === 0 || isFallbackAniListCollection(payload.seasonal))
        )) ||
        (segment === 'upcoming' && (!Array.isArray(payload.upcoming) || payload.upcoming.length === 0 || isFallbackAniListCollection(payload.upcoming)));

      if (shouldUseBrowserData) {
        const directData = await loadBrowserSections();
        if (directData) {
          if (segment === 'popular') {
            setPopularData(directData.popularSorted || []);
          } else if (segment === 'topRated') {
            setTopRatedData({
              top100: directData.top100Sorted || [],
              seasonal: directData.seasonalSorted || [],
            });
          } else if (segment === 'upcoming') {
            setUpcomingData(directData.upcomingSorted || []);
          }
          return;
        }
      }

      if (segment === 'popular') {
        setPopularData(Array.isArray(payload.popular) ? payload.popular : []);
      } else if (segment === 'topRated') {
        setTopRatedData({
          top100: Array.isArray(payload.top100) ? payload.top100 : [],
          seasonal: Array.isArray(payload.seasonal) ? payload.seasonal : [],
        });
      } else if (segment === 'upcoming') {
        setUpcomingData(Array.isArray(payload.upcoming) ? payload.upcoming : []);
      }

      if (Array.isArray(payload.hindiIds) && payload.hindiIds.length > 0) {
        setRemoteHindiIds((prev) => Array.from(new Set([...prev, ...payload.hindiIds.map(String)])));
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
      const directData = await loadBrowserSections();
      if (directData) {
        if (segment === 'popular') {
          setPopularData(directData.popularSorted || []);
          return;
        }
        if (segment === 'topRated') {
          setTopRatedData({
            top100: directData.top100Sorted || [],
            seasonal: directData.seasonalSorted || [],
          });
          return;
        }
        if (segment === 'upcoming') {
          setUpcomingData(directData.upcomingSorted || []);
          return;
        }
      }
      setSegmentErrors((prev) => ({
        ...prev,
        [segment]: 'Failed to load this section right now.',
      }));
    } finally {
      setLoadingSegment((current) => (current === segment ? '' : current));
    }
  }, [loadBrowserSections]);

  useEffect(() => {
    const needsPopular = activeSegment === 'popular' && popularData.length === 0;
    const needsTopRated = activeSegment === 'topRated'
      && topRatedData.top100.length === 0
      && topRatedData.seasonal.length === 0;
    const needsUpcoming = activeSegment === 'upcoming' && upcomingData.length === 0;

    if (!needsPopular && !needsTopRated && !needsUpcoming) return undefined;
    if (requestedSegmentsRef.current.has(activeSegment)) return undefined;

    const controller = new AbortController();
    fetchSegmentData(activeSegment, controller.signal);
    return () => controller.abort();
  }, [activeSegment, fetchSegmentData, popularData.length, topRatedData.seasonal.length, topRatedData.top100.length, upcomingData.length]);

  const renderSegmentContent = () => {
    if (activeSegment === 'topRated') {
      const isLoading = loadingSegment === 'topRated'
        && topRatedData.top100.length === 0
        && topRatedData.seasonal.length === 0;
      if (isLoading) {
        return (
          <div className="lg:flex lg:flex-row justify-between lg:gap-20 mt-4">
            <VerticalList data={[]} mobiledata={[]} id="Top 10 Anime" />
            <VerticalList data={[]} id="Seasonal Anime" />
          </div>
        );
      }
      if (!topRatedData.top100.length && !topRatedData.seasonal.length) {
        return <EmptyState message={segmentErrors.topRated || 'Top rated anime will appear here.'} />;
      }
      return (
        <div className="lg:flex lg:flex-row justify-between lg:gap-20 mt-4">
          <VerticalList data={topRatedData.top100} mobiledata={topRatedData.seasonal} id="Top 10 Anime" />
          <VerticalList data={topRatedData.seasonal} id="Seasonal Anime" />
        </div>
      );
    }

    if (activeSegment === 'upcoming') {
      if (loadingSegment === 'upcoming' && upcomingData.length === 0) {
        return <TopUpcomingSection data={[]} />;
      }
      if (!upcomingData.length) {
        return <EmptyState message={segmentErrors.upcoming || 'Upcoming anime will appear here.'} />;
      }
      return <TopUpcomingSection data={upcomingData} />;
    }

    const activeData = activeSegment === 'popular' ? popularData : trending;
    const isLoadingPopular = loadingSegment === 'popular' && activeSegment === 'popular' && activeData.length === 0;
    const isLoadingTrending = activeSegment === 'trending' && (!activeData || activeData.length === 0);

    if (isLoadingPopular || isLoadingTrending) {
      return (
        <Animecards
          data={[]}
          cardid={activeSegment}
          show={false}
          hindiIds={mergedHindiIds}
          compactPadding
        />
      );
    }
    if (!activeData?.length) {
      return <EmptyState message={segmentErrors[activeSegment] || 'Anime will appear here.'} />;
    }

    return (
      <Animecards
        data={activeData}
        cardid={activeSegment}
        show={false}
        hindiIds={mergedHindiIds}
        compactPadding
      />
    );
  };

  const activateSegment = (segmentId) => {
    const canRetryPopular = segmentId === 'popular' && popularData.length === 0;
    const canRetryTopRated = segmentId === 'topRated'
      && topRatedData.top100.length === 0
      && topRatedData.seasonal.length === 0;
    const canRetryUpcoming = segmentId === 'upcoming' && upcomingData.length === 0;
    if (segmentErrors[segmentId] && (canRetryPopular || canRetryTopRated || canRetryUpcoming)) {
      requestedSegmentsRef.current.delete(segmentId);
    }
    setActiveSegment(segmentId);
  };

  const segments = [
    { id: 'trending', label: 'Trending' },
    { id: 'popular', label: 'All Time Popular' },
    { id: 'topRated', label: 'Top Rated' },
    { id: 'upcoming', label: 'Upcoming' },
  ];

  return (
    <div className={styles.container}>
      <div className="flex items-center justify-between px-1">
        <SectionHeading title="Explore Anime" />
      </div>

      <div className={styles.segmentWrapper}>
        {segments.map((segment) => (
          <button
            key={segment.id}
            className={`${styles.segmentButton} ${activeSegment === segment.id ? styles.active : ''}`}
            onClick={() => activateSegment(segment.id)}
          >
            {segment.label}
          </button>
        ))}
      </div>

      <div className={styles.contentWrapper}>
        {perf.motionEnabled ? (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSegment}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 * (perf.motionDurationFactor || 1), ease: [0.23, 1, 0.32, 1] }}
            >
              {renderSegmentContent()}
            </motion.div>
          </AnimatePresence>
        ) : (
          <div key={activeSegment}>
            {renderSegmentContent()}
          </div>
        )}
      </div>
    </div>
  );
};

export default SegmentedAnimeSection;
