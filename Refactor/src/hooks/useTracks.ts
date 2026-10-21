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

  const insertTrackForDuplicate = useCallback(
    (newTrack: ITrack, activeIndex: number): void => {
      setTracks((prev) => {
        const actives = prev.filter((track) => !track.archived);
        const clamped = Math.max(0, Math.min(activeIndex, actives.length));

        let seen = 0;
        let inserted = false;
        const result: ITrack[] = [];
        for (const track of prev) {
          if (track.archived) {
            result.push(track);
            continue;
          }
          if (seen === clamped) {
            result.push(newTrack);
            inserted = true;
          }
          result.push(track);
          seen += 1;
        }
        if (!inserted) {
          result.push(newTrack);
        }
        return result;
      });
    },
    [],
  );

  const archiveTrack = useCallback((id: string): void => {
    setTracks((prev) =>
      prev.map((track) => (track.id === id ? { ...track, archived: true } : track)),
    );
  }, []);

  const archiveAllTracks = useCallback((): void => {
    setTracks((prev) =>
      prev.map((track) => (track.archived ? track : { ...track, archived: true })),
    );
  }, []);

  const restoreTracks = useCallback((next: ITrack[]): void => {
    setTracks(next);
  }, []);

  // Полное удаление треков из массива (архивирование оставляет их с флагом).
  // Предикат возвращает true для треков, которые надо удалить.
  const deleteTracksWhere = useCallback(
    (predicate: (track: ITrack) => boolean): void => {
      setTracks((prev) => prev.filter((track) => !predicate(track)));
    },
    [],
  );

  return {
    tracks,
    createTrack,
    renameTrack,
    insertTrack,
    archiveTrack,
    archiveAllTracks,
    moveTrack,
    insertTrackForDuplicate,
    restoreTracks,
    deleteTracksWhere,
  };
}
