"use client"
import { useState, useEffect, useCallback } from "react";

function useVideoProgressSave() {
  const [settings, setSettings] = useState({});

  useEffect(() => {
    const storedSettings = localStorage?.getItem("vidstack_settings");
    if (storedSettings) {
      try {
        setSettings(JSON.parse(storedSettings));
      } catch (e) {
        console.error("Error parsing vidstack_settings from localStorage", e);
      }
    }
  }, []);

  const getVideoProgress = useCallback((id) => {
    return settings[id];
  }, [settings]);

  const UpdateVideoProgress = useCallback((id, data) => {
    setSettings(prev => {
      const updatedSettings = { ...prev, [id]: data };
      if (typeof window !== 'undefined') {
        localStorage.setItem("vidstack_settings", JSON.stringify(updatedSettings));
      }
      return updatedSettings;
    });
  }, []);

  return [getVideoProgress, UpdateVideoProgress];
}

export default useVideoProgressSave;
