import { useCallback, useEffect, useRef, useState } from 'react';
import { ITrack, TrackColor, TrackIcon } from '../types/track';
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

  const createTrack = useCallback(
    (name: string, color?: TrackColor, icon?: TrackIcon): void => {
      setTracks((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          name: name.trim() || 'Новый трек',
          ...(color ? { color } : {}),
          ...(icon ? { icon } : {}),
        },
      ]);
    },
    [],
  );

  const renameTrack = useCallback(
    (id: string, name: string, color?: TrackColor, icon?: TrackIcon): void => {
      setTracks((prev) =>
        prev.map((track) =>
          track.id === id ? { ...track, name, color, icon } : track,
        ),
      );
    },
    [],
  );

  const deleteTrack = useCallback((id: string): void => {
    setTracks((prev) => prev.filter((track) => track.id !== id));
  }, []);

  const insertTrack = useCallback((track: ITrack, index: number): void => {
    setTracks((prev) => {
      const next = [...prev];
      const clamped = Math.max(0, Math.min(index, next.length));
      next.splice(clamped, 0, track);
      return next;
    });
  }, []);

  const moveTrack = useCallback((id: string, targetIndex: number): void => {
    setTracks((prev) => {
      const dragged = prev.find((track) => track.id === id);
      if (!dragged) return prev;
      const activeOthers = prev.filter(
        (track) => !track.archived && track.id !== id,
      );
      const clamped = Math.max(0, Math.min(targetIndex, activeOthers.length));
      const reorderedActive = [...activeOthers];
      reorderedActive.splice(clamped, 0, dragged);
      let activeIndex = 0;
      return prev.map((track) => {
        if (track.archived) return track;
        const next = reorderedActive[activeIndex];
        activeIndex += 1;
        return next;
      });
    });
  }, []);

  const archiveTrack = useCallback((id: string): void => {
    setTracks((prev) =>
      prev.map((track) => (track.id === id ? { ...track, archived: true } : track)),
    );
  }, []);

  const restoreTracks = useCallback((next: ITrack[]): void => {
    setTracks(next);
  }, []);

  return {
    tracks,
    createTrack,
    renameTrack,
    deleteTrack,
    insertTrack,
    archiveTrack,
    moveTrack,
    restoreTracks,
  };
}
