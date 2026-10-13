import { useCallback, useEffect, useRef, useState } from 'react';
import { ITrack } from '../types/track';
import { loadTracksFromStorage, saveTracksToStorage } from '../utils/tracksStorage';

export function useTracks() {
  const [tracks, setTracks] = useState<ITrack[]>(() => loadTracksFromStorage());
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    saveTracksToStorage(tracks);
  }, [tracks]);

  const createTrack = useCallback((name: string): void => {
    setTracks((prev) => [...prev, { id: crypto.randomUUID(), name }]);
  }, []);

  return { tracks, createTrack };
}
