"use client"
import { useState, useEffect } from "react";

function useVideoProgressSave() {
  const [settings, setSettings] = useState({});

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedSettings = localStorage.getItem("vidstack_settings");
      if (storedSettings) {
        try {
          setSettings(JSON.parse(storedSettings));
        } catch (e) {
          console.error("Error parsing vidstack_settings from localStorage", e);
        }
      }
    }
  }, []);

  const getVideoProgress = (id) => {
    return settings[id];
  };

  const UpdateVideoProgress = (id, data) => {
    const updatedSettings = { ...settings, [id]: data };
    setSettings(updatedSettings);

    if (typeof window !== 'undefined') {
      localStorage.setItem("vidstack_settings", JSON.stringify(updatedSettings));
    }
  };

  return [getVideoProgress, UpdateVideoProgress];
}

export default useVideoProgressSave;
