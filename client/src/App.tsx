import { useEffect, useState, type ReactNode } from 'react';
import { Center, Loader, Text } from '@mantine/core';
import { kanbanApi } from './api/kanban';
import type { KanbanCurrentUser } from './types/kanban';
import { AppAuthContext } from './app-auth';
import KanbanBoard from './components/KanbanBoard/KanbanBoard';
import RatingPage from './pages/RatingPage/RatingPage';
import WelcomeSplash from './components/WelcomeSplash/WelcomeSplash';

import IdeasPage from './pages/IdeasPage/IdeasPage';

type AppView = 'ideas' | 'kanban' | 'rating';

function getCurrentTabNum() {
  // временно: пока нет нормальной авторизации
  return 1002;
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<KanbanCurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ideaId, setIdeaId] = useState('');
  const [taskId, setTaskId] = useState<number>();
  const [view, setView] = useState<AppView>(location.hash === '#ideas' ? 'ideas' : 'kanban');
  const [showWelcome, setShowWelcome] = useState(false);

  useEffect(() => {
    // при старте приложения загружаем текущего пользователя
    const loadCurrentUser = async () => {
      setLoading(true);
      setError('');

      try {
        const user = await kanbanApi.getCurrentUser(getCurrentTabNum());
        setCurrentUser(user);
        setShowWelcome(location.hash !== '#ideas');
      } catch (err) {
        console.error('Ошибка загрузки текущего пользователя:', err);
        setError(
          err instanceof Error
            ? err.message
            : 'Не удалось загрузить текущего пользователя'
        );
      } finally {
        setLoading(false);
      }
    };

    loadCurrentUser();
  }, []);

  let content: ReactNode;

  if (loading) {
    content = (
      <Center h="100vh">
        <Loader />
      </Center>
    );
  } else if (error || !currentUser) {
    content = (
      <Center h="100vh">
        <Text c="red">{error || 'Пользователь не найден'}</Text>
      </Center>
    );
  } else {
    content = (
      <AppAuthContext.Provider value={{ currentUser }}>
        {showWelcome && (
          <WelcomeSplash
            imageSrc={`${import.meta.env.BASE_URL}welcome/kanban-spring.png`}
            onFinish={() => setShowWelcome(false)}
          />
        )}

        {view === 'kanban' ? (
          <KanbanBoard initialTask={taskId}
            onOpenIdea={id => { setIdeaId(id); setView('ideas'); }}
            onIdeasClick={() => { setIdeaId(''); setView('ideas'); }} onRatingClick={() => { setTaskId(undefined); setView('rating'); }} />
        ) : (
          view === 'ideas' ? (
            <IdeasPage user={currentUser} initialIdea={ideaId}
              onTask={id => { setTaskId(id); setView('kanban'); }}
              onBack={() => { setTaskId(undefined); setView('kanban'); }} />
          ) : <RatingPage onBackClick={() => setView('kanban')} />
        )}
      </AppAuthContext.Provider>
    );
  }

  return content;
}