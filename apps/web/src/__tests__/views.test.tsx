import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { ConnectionBanner } from '../shared/components/connectionBanner';
import { ContinueRoomModal } from '../continueRoomModal';
import { GameCanvasView } from '../gameCanvas/gameCanvas.view';
import { DRAW_TOOLS, PALETTE } from '../gameCanvas/gameCanvas.types';
import { GameChat } from '../gameChat';
import { HomeView } from '../home/home.view';
import { PlayerList } from '../playerList';
import { Countdown } from '../shared/components/countdown';
import { Toast, ToastViewport } from '../shared/components/toast';
import type { RoomListItem } from '../services/api/rooms';
import type { PublicPlayer } from '../services/protocol/events';
import { createRef } from 'react';

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

const room = (overrides: Partial<RoomListItem> = {}): RoomListItem => ({
  id: 'ABC123',
  code: 'ABC123',
  name: 'Sala do Suel',
  theme: 'Bosses de Dark Souls 2',
  status: 'waiting',
  statusLabel: 'Aguardando jogadores',
  playerCount: 2,
  maxPlayers: 8,
  joinable: true,
  scoreTarget: 120,
  roundDurationSeconds: 90,
  allowJoinInProgress: false,
  ...overrides,
});

const homeProps = {
  nickname: 'Suel',
  nicknameError: null,
  rooms: [] as RoomListItem[],
  isLoading: false,
  loadError: null,
  actionError: null,
  joiningRoomId: null,
  onNicknameChange: vi.fn(),
  onCreateRoom: vi.fn(),
  onJoinRoom: vi.fn(),
  onRefresh: vi.fn(),
};

describe('HomeView', () => {
  it('mostra o estado de carregamento', () => {
    renderWithRouter(<HomeView {...homeProps} isLoading />);
    expect(screen.getByText('Procurando salas...')).toBeInTheDocument();
  });

  it('mostra o estado vazio quando não há salas', () => {
    renderWithRouter(<HomeView {...homeProps} />);
    expect(screen.getByText(/Nenhuma sala aberta agora/)).toBeInTheDocument();
  });

  it('mostra o erro de carregamento', () => {
    renderWithRouter(<HomeView {...homeProps} loadError="Servidor fora do ar" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Servidor fora do ar');
  });

  it('lista salas e chama o callback de entrada', async () => {
    const onJoinRoom = vi.fn();
    renderWithRouter(<HomeView {...homeProps} rooms={[room()]} onJoinRoom={onJoinRoom} />);

    expect(screen.getByText('Sala do Suel')).toBeInTheDocument();
    expect(screen.getByText('Tema: Bosses de Dark Souls 2')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(onJoinRoom).toHaveBeenCalledWith('ABC123');
  });

  it('desabilita a entrada em salas fechadas', () => {
    renderWithRouter(
      <HomeView
        {...homeProps}
        rooms={[room({ joinable: false, statusLabel: 'Partida em andamento' })]}
      />,
    );

    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled();
  });
});

describe('ContinueRoomModal', () => {
  it('não renderiza quando está fechado', () => {
    const { container } = render(
      <ContinueRoomModal
        open={false}
        currentTheme="Animais"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('continua com o mesmo tema', async () => {
    const onConfirm = vi.fn();
    render(
      <ContinueRoomModal
        open
        currentTheme="Animais"
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByText(/Deseja continuar com o mesmo tema/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(onConfirm).toHaveBeenCalledWith('sameTheme');
  });

  it('exige um tema válido ao escolher um novo', async () => {
    const onConfirm = vi.fn();
    render(
      <ContinueRoomModal
        open
        currentTheme="Animais"
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    await userEvent.click(screen.getByRole('radio', { name: 'Novo tema' }));
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText(/pelo menos 3 caracteres/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Novo tema'), 'Filmes de terror');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(onConfirm).toHaveBeenCalledWith('newTheme', 'Filmes de terror');
  });
});

describe('Countdown', () => {
  it('desenha os segundos restantes a partir do relógio do servidor', () => {
    render(<Countdown endsAt={Date.now() + 30_000} serverOffsetMs={0} totalSeconds={60} />);
    expect(screen.getByText(/^(30|29)s$/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  });

  it('não renderiza nada sem prazo definido', () => {
    const { container } = render(<Countdown endsAt={null} serverOffsetMs={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('corrige o desvio entre os relógios', () => {
    // O servidor está 10 s "à frente" do navegador.
    render(<Countdown endsAt={Date.now() + 40_000} serverOffsetMs={10_000} />);
    expect(screen.getByText(/^(30|29)s$/)).toBeInTheDocument();
  });
});

describe('Toast', () => {
  it('mostra o aviso fora do layout e permite fechá-lo', async () => {
    const onDismiss = vi.fn();
    render(
      <ToastViewport>
        <Toast message="Calma aí! Muitas mensagens." tone="error" onDismiss={onDismiss} />
      </ToastViewport>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Calma aí! Muitas mensagens.');
    await userEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

describe('controles do quadro', () => {
  const canvasProps = {
    containerRef: createRef<HTMLDivElement>(),
    canvasRef: createRef<HTMLCanvasElement>(),
    drawerName: 'Jhow',
    drawerWord: 'Tucano',
    isDrawer: false,
    roundPhase: 'drawing' as const,
    hintDisplay: null,
    wordChoices: null,
    canRequestHint: false,
    hintsUsed: 0,
    maxHints: 3,
    roundResult: null,
    timerEndsAt: Date.now() + 30_000,
    timerTotalSeconds: 60,
    serverOffsetMs: 0,
    tool: 'pen' as const,
    color: '#000000',
    width: 6,
    opacity: 1,
    canUndo: false,
    canRedo: false,
    palette: PALETTE,
    tools: DRAW_TOOLS,
    onSelectTool: vi.fn(),
    onSelectColor: vi.fn(),
    onSelectWidth: vi.fn(),
    onSelectOpacity: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onClear: vi.fn(),
    onChooseWord: vi.fn(),
    onRequestHint: vi.fn(),
    onPointerDown: vi.fn(),
    onPointerMove: vi.fn(),
    onPointerUp: vi.fn(),
  };

  it('esconde as ferramentas de quem não está desenhando', () => {
    render(<GameCanvasView {...canvasProps} canDraw={false} />);

    expect(screen.queryByRole('button', { name: /Lápis/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Limpar o quadro' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Sua palavra: Tucano')).not.toBeInTheDocument();
    expect(screen.getByText('Jhow está desenhando')).toBeInTheDocument();
  });

  it('mostra as ferramentas para o desenhista', () => {
    render(<GameCanvasView {...canvasProps} canDraw isDrawer />);

    expect(screen.getByRole('button', { name: /Lápis/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lata de tinta' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retângulo preenchido' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Limpar o quadro' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Desfazer/ })).toBeDisabled();
    // Ferramentas que o Gartic não tem.
    expect(screen.getByRole('button', { name: 'Seta' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Estrela' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spray' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Conta-gotas' })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /Espessura/ })).toHaveValue('6');
    expect(screen.getByRole('slider', { name: /Opacidade/ })).toHaveValue('100');
    expect(screen.getByLabelText('Sua palavra: Tucano')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dica (-1 pt)' })).toBeDisabled();
  });

  it('mostra as duas opções somente ao desenhista durante a escolha', async () => {
    const onChooseWord = vi.fn();
    const { rerender } = render(
      <GameCanvasView
        {...canvasProps}
        canDraw={false}
        isDrawer
        roundPhase="choosing"
        wordChoices={['Tucano', 'Arara']}
        onChooseWord={onChooseWord}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Lápis' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Arara' }));
    expect(onChooseWord).toHaveBeenCalledWith(1);

    rerender(
      <GameCanvasView
        {...canvasProps}
        canDraw={false}
        isDrawer={false}
        roundPhase="choosing"
        wordChoices={null}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Jhow está escolhendo');
    expect(screen.queryByRole('button', { name: 'Tucano' })).not.toBeInTheDocument();
  });

  it('mostra a dica no topo e permite pedi-la antes do primeiro acerto', async () => {
    const onRequestHint = vi.fn();
    render(
      <GameCanvasView
        {...canvasProps}
        canDraw
        isDrawer
        hintDisplay="6 letras"
        canRequestHint
        onRequestHint={onRequestHint}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Dica6 letras');
    await userEvent.click(screen.getByRole('button', { name: 'Dica (-1 pt)' }));
    expect(onRequestHint).toHaveBeenCalledOnce();
  });

  it('revela a resposta dentro do quadro no intervalo', () => {
    render(
      <GameCanvasView
        {...canvasProps}
        canDraw={false}
        roundResult={{
          type: 'round.ended',
          eventId: 'event-1',
          timestamp: 1,
          roundId: 'round-1',
          reason: 'timeUp',
          word: 'robô',
          drawerId: 'p1',
          drawerName: 'Jhow',
          drawerPoints: 0,
          hits: [],
          scoreboard: [],
          nextPhaseEndsAt: 10,
          serverTime: 1,
        }}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('A resposta era:robô');
  });
});

describe('ConnectionBanner', () => {
  it('tranquiliza sobre os pontos enquanto tenta voltar', () => {
    render(<ConnectionBanner status="reconnecting" />);
    expect(screen.getByText(/seus pontos estão guardados/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('oferece nova tentativa quando desiste sozinho', async () => {
    const onRetry = vi.fn();
    render(<ConnectionBanner status="failed" onRetry={onRetry} />);

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('não mostra nada com a conexão aberta', () => {
    const { container } = render(<ConnectionBanner status="open" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('GameChat', () => {
  const chatProps = {
    messages: [
      {
        id: 'm1',
        kind: 'system' as const,
        authorId: null,
        authorName: null,
        text: 'Bem-vindo',
      },
      { id: 'm2', kind: 'player' as const, authorId: 'p2', authorName: 'Jhow', text: 'arara' },
    ],
    currentPlayerId: 'p1',
    canGuess: true,
    isDrawer: false,
    hasGuessed: false,
    guessFeedback: null,
    onSend: vi.fn(),
  };

  it('mostra as mensagens e envia o palpite', async () => {
    const onSend = vi.fn();
    render(<GameChat {...chatProps} onSend={onSend} />);

    expect(screen.getByText('Bem-vindo')).toBeInTheDocument();
    expect(screen.getByText('arara')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Mensagem'), 'tucano{Enter}');
    expect(onSend).toHaveBeenCalledWith('tucano');
  });

  it('rola para o fim mesmo depois de o histórico bater no teto', () => {
    const guess = (index: number) => ({
      id: `m${index}`,
      kind: 'player' as const,
      authorId: 'p2',
      authorName: 'Jhow',
      text: `palpite ${index}`,
    });
    const full = Array.from({ length: 120 }, (_, index) => guess(index));

    const { container, rerender } = render(<GameChat {...chatProps} messages={full} />);
    const list = container.querySelector('.game-chat__messages') as HTMLUListElement;

    // jsdom não faz layout: fixamos a altura e observamos a escrita em scrollTop.
    let scrollTop = 0;
    Object.defineProperty(list, 'scrollHeight', { value: 900, configurable: true });
    Object.defineProperty(list, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
    });

    // O reducer corta o histórico em MAX_CHAT: daqui em diante chega mensagem
    // nova sem o total mudar.
    rerender(<GameChat {...chatProps} messages={[...full.slice(1), guess(120)]} />);

    expect(list.scrollTop).toBe(900);
  });

  it('avisa o desenhista para não entregar a palavra', () => {
    render(<GameChat {...chatProps} isDrawer canGuess={false} />);
    expect(
      screen.getByPlaceholderText('Você está desenhando — nada de entregar a palavra!'),
    ).toBeInTheDocument();
  });

  it('mostra a confirmação de acerto com os pontos', () => {
    render(
      <GameChat {...chatProps} guessFeedback={{ outcome: 'correct', points: 640, at: 1 }} />,
    );
    expect(screen.getByText('Você acertou! +640 pontos')).toBeInTheDocument();
  });

  it('não avisa nada quando o palpite é só errado', () => {
    render(<GameChat {...chatProps} guessFeedback={{ outcome: 'wrong', points: 0, at: 1 }} />);
    expect(screen.queryByText(/Não foi dessa vez/)).not.toBeInTheDocument();
  });

  it('avisa quando o palpite ficou perto', () => {
    render(<GameChat {...chatProps} guessFeedback={{ outcome: 'close', points: 0, at: 1 }} />);
    expect(screen.getByText('Quase! Você está muito perto.')).toBeInTheDocument();
  });

  it('bloqueia o envio quando a conexão está fora', () => {
    render(<GameChat {...chatProps} disabled />);
    expect(screen.getByLabelText('Mensagem')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  });
});

describe('PlayerList', () => {
  const players: PublicPlayer[] = [
    {
      id: 'p1',
      nickname: 'Suel',
      score: 300,
      roundScore: 0,
      connected: true,
      isLeader: true,
      isDrawing: false,
      hasGuessed: false,
    },
    {
      id: 'p2',
      nickname: 'Jhow',
      score: 900,
      roundScore: 0,
      connected: false,
      isLeader: false,
      isDrawing: true,
      hasGuessed: true,
    },
  ];

  it('ordena por pontuação e marca você', () => {
    render(
      <PlayerList players={players} currentPlayerId="p1" canKick={false} onKick={vi.fn()} />,
    );

    const names = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(names[0]).toContain('Jhow');
    expect(names[1]).toContain('Suel');
    expect(screen.getByText('você')).toBeInTheDocument();
    expect(screen.getByText('offline')).toBeInTheDocument();
  });

  it('só oferece expulsão ao líder e nunca contra si mesmo', () => {
    const onKick = vi.fn();
    render(<PlayerList players={players} currentPlayerId="p1" canKick onKick={onKick} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName('Remover Jhow da sala');
  });
});

describe('mensagens retidas pelo servidor', () => {
  it('marca visualmente a mensagem que só o autor enxerga', () => {
    render(
      <GameChat
        messages={[
          {
            id: 'm1',
            kind: 'close',
            authorId: 'p1',
            authorName: 'Suel',
            text: 'tucanoo',
          },
        ]}
        currentPlayerId="p1"
        canGuess
        isDrawer={false}
        hasGuessed={false}
        guessFeedback={{ outcome: 'close', points: 0, at: 1 }}
        onSend={vi.fn()}
      />,
    );

    expect(screen.getByText('tucanoo').closest('li')).toHaveClass('game-chat__message--close');
    expect(screen.getByText('Quase! Você está muito perto.')).toBeInTheDocument();
  });
});
