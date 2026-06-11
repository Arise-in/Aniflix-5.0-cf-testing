"use client";

// @ts-nocheck
import React from "react";
import type { ReactNode } from 'react';

import {
  Menu,
  Tooltip,
  useCaptionOptions,
  type MenuPlacement,
  type TooltipPlacement,
  useVideoQualityOptions,
  useMediaState,
  usePlaybackRateOptions,
  useAudioOptions,
} from "@vidstack/react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  RadioButtonIcon,
  RadioButtonSelectedIcon,
  SettingsIcon,
} from "@vidstack/react/icons";
import { 
  Settings2, 
  Subtitles, 
  Gauge, 
  FastForward, 
  Play, 
  StepForward, 
  Timer,
  Download as DownloadIcon,
  Music,
} from "lucide-react";
import { AmbientIcon } from "@/components/AmbientIcon";
import { useMobilePortrait } from "@/components/videoplayer/useMobilePortrait";

import buttonStyles from '../styles/button.module.css';
import styles from '../styles/menu.module.css';
import tooltipStyles from '../styles/tooltip.module.css';
import { useNowPlaying, useSettings } from '@/lib/store';
import { useStore } from 'zustand';

export interface SettingsProps {
  placement: MenuPlacement;
  tooltipPlacement: TooltipPlacement;
  offset?: number;
  subtitles?: any
}

export const menuClass =
'z-30 flex cust-scroll h-[var(--menu-height)] max-h-[180px] lg:max-h-[400px] min-w-[260px] flex-col overflow-y-auto overscroll-y-contain rounded-md border border-white/10 bg-black p-1 font-sans text-[15px] font-medium outline-none backdrop-blur-sm transition-[height] duration-300 will-change-[height] data-[resizing]:overflow-hidden';

export function Settings({ placement, tooltipPlacement, subtitles }: SettingsProps) {
  const isMobilePortrait = useMobilePortrait();
  const contentStyle = isMobilePortrait
    ? {
        position: "fixed" as const,
        left: "50%",
        right: "auto",
        top: "auto",
        bottom: "max(16px, calc(env(safe-area-inset-bottom, 0px) + 16px))",
        transform: "translateX(-50%)",
        width: "min(92vw, 380px)",
        maxHeight: "72vh",
        borderRadius: "28px",
        background:
          "linear-gradient(180deg, rgba(24,24,31,0.92) 0%, rgba(8,8,12,0.88) 100%)",
        boxShadow: "0 20px 60px rgba(0, 0, 0, 0.55)",
        padding: "8px",
      }
    : undefined;

  return (
    <Menu.Root className="parent">
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
      <Menu.Button className={`${styles.menuButton} ${buttonStyles.button}`}>
      <SettingsIcon className={styles.rotateIcon} />
        </Menu.Button>
      </Tooltip.Trigger>
      <Tooltip.Content
        className={`${tooltipStyles.tooltip} parent-data-[open]:hidden`}
        placement={tooltipPlacement}
        >
        Settings
      </Tooltip.Content>
      </Tooltip.Root>
      <Menu.Portal>
      <Menu.Content
          className={`${styles.menu} ${menuClass} ${isMobilePortrait ? "w-[min(92vw,380px)] max-h-[72vh] rounded-[28px]" : ""}`}
          placement={placement}
          style={contentStyle}
        >
          <AmbientSubmenu />
          <QualitySubmenu />
          <AudioSubmenu />
          {subtitles?.length > 0 && <CaptionSubmenu />}
          <SpeedSubmenu />
          <DownloadAction />
          <AutoSkipToggle />
          <AutoPlayToggle />
          <AutoNextToggle />
          <AutoNextSlider />
        </Menu.Content>

      </Menu.Portal>
  </Menu.Root>
);
}

function SpeedSubmenu() {
  const options = usePlaybackRateOptions(),
    hint =
      options.selectedValue === "1" ? "Normal" : options.selectedValue + "x";
  return (
    <Menu.Root>
      <SubmenuButton
        label="Playback Rate"
        hint={hint}
        icon={Gauge}
        disabled={options.disabled}
      />
      <Menu.Content className={styles.submenu}>
        <Menu.RadioGroup
          className="w-full flex flex-col"
          value={options.selectedValue}
        >
          {options.map(({ label, value, select }) => (
            <Radio value={value} onSelect={select} key={value}>
              {label}
            </Radio>
          ))}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Root>
  );
}

function CaptionSubmenu() {
  const options = useCaptionOptions(),
    hint = options.selectedTrack?.label ?? "Off";
  return (
    <Menu.Root>
      <SubmenuButton
        label="Captions"
        hint={hint}
        disabled={options.disabled}
        icon={Subtitles}
      />
      <Menu.Content className={styles.submenu}>
      <Menu.RadioGroup className={styles.radioGroup} value={options.selectedValue}>
          {options.map(({ label, value, select }) => (
            <Radio value={value} onSelect={select} key={value}>
              {label}
            </Radio>
          ))}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Root>
  );
}


function AutoPlayToggle() {
  const settings = useStore(useSettings, (state) => state.settings);
  const isSelected = settings?.autoplay ?? false;

  return (
    <div
      role="button"
      tabIndex={0}
      className={styles.submenuButton}
      onClick={() => {
        useSettings.setState({
          settings: { ...useSettings.getState().settings, autoplay: !isSelected },
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          useSettings.setState({
            settings: { ...useSettings.getState().settings, autoplay: !isSelected },
          });
        }
      }}
    >
      <Play className={styles.submenuIcon} />
      <span className={styles.submenuLabel}>Autoplay Video</span>
      <span className={styles.submenuHint}>{isSelected ? "On" : "Off"}</span>
    </div>
  );
}

function AutoNextToggle() {
  const settings = useStore(useSettings, (state) => state.settings);
  const isSelected = settings?.autonext ?? false;

  return (
    <div
      role="button"
      tabIndex={0}
      className={styles.submenuButton}
      onClick={() => {
        useSettings.setState({
          settings: { ...useSettings.getState().settings, autonext: !isSelected },
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          useSettings.setState({
            settings: { ...useSettings.getState().settings, autonext: !isSelected },
          });
        }
      }}
    >
      <StepForward className={styles.submenuIcon} />
      <span className={styles.submenuLabel}>Autoplay Next</span>
      <span className={styles.submenuHint}>{isSelected ? "On" : "Off"}</span>
    </div>
  );
}

function AutoNextSlider() {
  const settings = useStore(useSettings, (state) => state.settings);

  return (
    <div className="flex flex-col p-2.5 gap-2 border-t border-white/10 mt-1">
      <div className="flex justify-between text-[13px] text-white/70">
        <span className="flex items-center gap-2">
           <Timer className="w-4 h-4" />
           Auto-Next Delay
        </span>
        <span className="font-mono text-primary">{settings?.nextDelay || 0}s</span>
      </div>
        <input
          type="range"
          min="0"
          max="30"
          step="1"
          className="w-full h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0"
          value={settings?.nextDelay || 5}
        onChange={(e) => {
           useSettings.setState({
             settings: { ...useSettings.getState().settings, nextDelay: parseInt(e.target.value) }
           });
        }}
      />
    </div>
  );
}

function AutoSkipToggle() {
  const settings = useStore(useSettings, (state) => state.settings);
  const isSelected = settings?.autoskip ?? false;

  return (
    <div
      role="button"
      tabIndex={0}
      className={styles.submenuButton}
      onClick={() => {
        useSettings.setState({
          settings: { ...useSettings.getState().settings, autoskip: !isSelected },
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          useSettings.setState({
            settings: { ...useSettings.getState().settings, autoskip: !isSelected },
          });
        }
      }}
    >
      <FastForward className={styles.submenuIcon} />
      <span className={styles.submenuLabel}>AutoSkip</span>
      <span className={styles.submenuHint}>{isSelected ? "On" : "Off"}</span>
    </div>
  );
}

function DownloadAction() {
  const nowPlaying = useStore(useNowPlaying, (state) => state.nowPlaying);
  const downloadUrl =
    nowPlaying?.directDownload ||
    nowPlaying?.download ||
    nowPlaying?.downloads?.[0]?.directDownload ||
    nowPlaying?.downloads?.[0]?.download ||
    nowPlaying?.src ||
    null;

  if (!downloadUrl) return null;

  return (
    <div
      role="button"
      tabIndex={0}
      className={styles.submenuButton}
      onClick={() => {
        if (typeof window === "undefined") return;
        window.open(downloadUrl, "_blank", "noopener,noreferrer");
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        if (typeof window === "undefined") return;
        window.open(downloadUrl, "_blank", "noopener,noreferrer");
      }}
    >
      <DownloadIcon className={styles.submenuIcon} />
      <span className={styles.submenuLabel}>Download</span>
      <span className={styles.submenuHint}>Open</span>
    </div>
  );
}


function AudioSubmenu() {
  const options = useAudioOptions();
  const hint = options.selectedTrack?.label ?? "Default";
  return (
    <Menu.Root>
      <SubmenuButton
        label="Audio"
        hint={hint}
        disabled={options.disabled}
        icon={Music}
      />
      <Menu.Content className={styles.submenu}>
        <Menu.RadioGroup
          className={styles.radioGroup}
          value={options.selectedValue}
        >
          {options.map(({ label, value, select }) => (
            <Radio value={value} onSelect={select} key={value}>
              {label}
            </Radio>
          ))}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Root>
  );
}

function QualitySubmenu() {
  const options = useVideoQualityOptions({ sort: "descending" }),
    autoQuality = useMediaState("autoQuality"),
    currentQualityText = options.selectedQuality ? options.selectedQuality.height + "p" : "",
    hint = !autoQuality ? currentQualityText : `Auto (${currentQualityText})`;

  return (
    <Menu.Root>
      <SubmenuButton
        label="Quality"
        hint={hint}
        disabled={options.disabled}
        icon={Settings2}
      />
      <Menu.Content className={styles.submenu}>
        <Menu.RadioGroup
         className={styles.radioGroup}
         value={options.selectedValue}
        >
          {options.map(({ label, value, bitrateText, select }) => (
            <Radio value={value} onSelect={select} key={value}>
              {label}
            </Radio>
          ))}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Root>
  );
}

function AmbientSubmenu() {
  const settings = useStore(useSettings, (state) => state.settings);
  const hint = settings?.ambilight ? "On" : "Off";

  return (
    <Menu.Root>
      <Menu.Button className={styles.submenuButton}>
        <ChevronLeftIcon className={styles.submenuCloseIcon} />
        <AmbientIcon className={styles.ambientIconLarge} variant="player" />
        <div className="flex flex-col items-start ml-1.5 text-left">
          <span className="text-[15px] font-medium text-white leading-none">Ambient mode</span>
          <span className="text-[10px] text-white/40 leading-tight mt-1">Consumes more internet</span>
        </div>
        <span className={styles.submenuHint}>{hint}</span>
        <ChevronRightIcon className={styles.submenuOpenIcon} />
      </Menu.Button>
      <Menu.Content className={styles.submenu}>
        <Menu.RadioGroup
          className={styles.radioGroup}
          value={settings?.ambilight ? "true" : "false"}
          onChange={(value) => {
            const boolValue = value === "true";
            useSettings.setState({ settings: { ...useSettings.getState().settings, ambilight: boolValue } });
          }}
        >
          <Radio value="true">On</Radio>
          <Radio value="false">Off</Radio>
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Root>
  );
}

export interface RadioProps extends Menu.RadioProps {}

function Radio({ children, ...props }: RadioProps) {
  return (
    <Menu.Radio
      className="ring-media-focus group relative flex w-full cursor-pointer select-none items-center justify-start rounded-sm p-2.5 outline-none data-[hocus]:bg-white/10 data-[focus]:ring-[3px]"
      {...props}
    >
      <RadioButtonIcon className="h-4 w-4 text-white group-data-[checked]:hidden" />
      <RadioButtonSelectedIcon
        className="text-media-brand hidden h-4 w-4 group-data-[checked]:block"
        type="radio-button-selected"
        />
      <span className="ml-2">{children}</span>
    </Menu.Radio>
  );
}

export interface SubmenuButtonProps {
  label: string;
  hint: any;
  disabled?: boolean;
  icon: React.ElementType;
}

function SubmenuButton({
  label,
  hint,
  icon: Icon,
  disabled,
}: SubmenuButtonProps) {
  return (
    <Menu.Button className={styles.submenuButton} disabled={disabled}>
      <ChevronLeftIcon className={styles.submenuCloseIcon} />
      <Icon className={styles.submenuIcon} />
      <span className={styles.submenuLabel}>{label}</span>
      <span className={styles.submenuHint}>{hint}</span>
      <ChevronRightIcon className={styles.submenuOpenIcon} />
    </Menu.Button>
  );
}
