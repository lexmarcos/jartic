import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import type { RoomClosedProps } from './roomClosed.types';

const DETAILS: Record<string, string> = {
  leaderFinished: 'O líder encerrou a sala. Nenhuma estatística foi guardada.',
  decisionTimeout: 'Ninguém decidiu continuar a tempo, então a sala foi fechada sozinha.',
  empty: 'Todo mundo saiu, então a sala deixou de existir.',
  idle: 'A sala ficou parada tempo demais e foi encerrada.',
};

export function useRoomClosedModel(props: RoomClosedProps) {
  const navigate = useNavigate();

  const handleGoHome = useCallback(() => navigate('/', { replace: true }), [navigate]);

  return {
    detail: props.reason ? (DETAILS[props.reason] ?? '') : '',
    handleGoHome,
  };
}
