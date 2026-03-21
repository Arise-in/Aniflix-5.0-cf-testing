"use client";

import captionStyles from '../../styles/captions.module.css';
import chapterTitleStyles from '../../styles/chapter-title.module.css';
import styles from '../../styles/video-layout.module.css';

import { Captions, ChapterTitle, Controls, Gesture, Spinner } from '@vidstack/react';
import * as Buttons from '../buttons';
import { Settings } from '../menus';
import * as Sliders from '../sliders';
import { TimeGroup } from '../time-group';

export interface VideoLayoutProps {
  groupedEp?: any;
  thumbnails?: string;
  subtitles?: any;
  poster?: string;
}

export function VideoLayout({ groupedEp, thumbnails, subtitles, poster }: VideoLayoutProps) {
  return (
    <>
      <Gestures />
      <Captions className={captionStyles.captions} />
      
      <Controls.Root hideDelay={1000}
        className={`${styles.controls} media-paused:bg-black/10 duration-200 media-controls:opacity-100 absolute inset-0 z-10 flex h-full w-full flex-col bg-gradient-to-t from-black/18 via-transparent to-black/22 opacity-0 transition-opacity`}
      >
       {/* Mobile Display */}
        <Controls.Group
          className={`duration-200 ease-out flex sm:hidden gap-5 items-center absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-20`}
        >
          <div className="sm:hidden backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.3)] bg-black/40 rounded-full">
            <Buttons.MobilePlayButton
              tooltipPlacement="top center"
            />
          </div>
        </Controls.Group>

        {/* Desktop Playbtn */}
        <Controls.Group
          className={`hidden media-paused:opacity-100 media-paused:scale-100 backdrop-blur-md scale-[150%] opacity-0 duration-200 ease-out sm:flex shadow-[0_8px_24px_rgba(0,0,0,0.3)] bg-black/40 rounded-full absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2`}
        >
          <Buttons.DesktopPlayButton tooltipPlacement="top center" />
        </Controls.Group>

        {/* LOADING */}
        <div className="pointer-events-none absolute inset-0 z-[100] flex h-full w-full items-center justify-center">
          <Spinner.Root
            className="opacity-0 transition-opacity duration-200 ease-linear media-buffering:animate-spin media-buffering:opacity-100"
            style={{ color: 'var(--media-brand, white)' }}
            size={88}
          >
            <Spinner.Track className="opacity-25" width={8} />
            <Spinner.TrackFill className="opacity-75" width={8} />
          </Spinner.Root>
        </div>

        {/* Desktop Display */}
        <div className={styles.spacer} />
        <Controls.Group className={`${styles.controlsGroup} mb-[2px]`}>
          <Sliders.Time thumbnails={thumbnails} />
        </Controls.Group>
        <Controls.Group className={`${styles.controlsGroup} pb-[6px]`}>
          <Buttons.Play tooltipPlacement="top start" />
          <Buttons.Mute tooltipPlacement="top" />
          <Sliders.Volume />
          <TimeGroup />
          <div className={styles.spacer} />
          <Settings placement="top end" tooltipPlacement="top" subtitles={subtitles} />
          <Buttons.Fullscreen tooltipPlacement="top end" />
        </Controls.Group>

        {/* mobile controls */}
        <Controls.Group className="flex sm:hidden w-full items-center px-1 z-20 mb-[-5px]">
          <div className="w-full flex items-center justify-between z-20">
            <TimeGroup />
            <div className="flex items-center gap-1">
              <Settings placement="top end" tooltipPlacement="top" subtitles={subtitles} />
              <Buttons.Fullscreen offset={10} tooltipPlacement="top end" />
            </div>
          </div>
        </Controls.Group>

        <Controls.Group className="flex sm:hidden w-full items-center px-1 pb-1 z-20 mb-[5px] ">
          <Sliders.Time thumbnails={thumbnails} />
        </Controls.Group>
      </Controls.Root>
    </>
  );
}

function Gestures() {
  return (
    <>
      <Gesture className={styles.gesture} event="pointerup" action="toggle:paused" />
      <Gesture className={styles.gesture} event="dblpointerup" action="toggle:fullscreen" />
      <Gesture className={styles.gesture} event="pointerup" action="toggle:controls" />
      <Gesture className={styles.gesture} event="dblpointerup" action="seek:-10" />
      <Gesture className={styles.gesture} event="dblpointerup" action="seek:10" />
    </>
  );
}
