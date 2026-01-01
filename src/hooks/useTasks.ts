import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DerivedTask, Metrics, Task } from '@/types';
import {
  computeAverageROI,
  computePerformanceGrade,
  computeRevenuePerHour,
  computeTimeEfficiency,
  computeTotalRevenue,
  withDerived,
  sortTasks as sortDerived,
} from '@/utils/logic';
import { generateSalesTasks } from '@/utils/seed';

interface UseTasksState {
  tasks: Task[];
  loading: boolean;
  error: string | null;
  derivedSorted: DerivedTask[];
  metrics: Metrics;
  lastDeleted: Task | null;

  addTask: (
    task: Omit<Task, 'id' | 'createdAt' | 'completedAt'> & { id?: string }
  ) => void;

  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  undoDelete: () => void;
  clearLastDeleted: () => void;
}

const INITIAL_METRICS: Metrics = {
  totalRevenue: 0,
  totalTimeTaken: 0,
  timeEfficiencyPct: 0,
  revenuePerHour: 0,
  averageROI: 0,
  performanceGrade: 'Needs Improvement',
};

export function useTasks(): UseTasksState {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastDeleted, setLastDeleted] = useState<Task | null>(null);
  const fetchedRef = useRef(false);

  function normalizeTasks(input: any[]): Task[] {
    const now = Date.now();
    return (Array.isArray(input) ? input : []).map((t, idx) => {
      const createdAt = t.createdAt
        ? new Date(t.createdAt).toISOString()
        : new Date(now - (idx + 1) * 86400000).toISOString();

      return {
        id: t.id ?? crypto.randomUUID(),
        title: t.title ?? '',
        revenue: Number.isFinite(Number(t.revenue)) ? Number(t.revenue) : 0,
        timeTaken: Number(t.timeTaken) > 0 ? Number(t.timeTaken) : 1,
        priority: t.priority ?? 'Medium',
        status: t.status ?? 'Todo',
        notes: t.notes,
        createdAt,
        completedAt: t.status === 'Done' ? t.completedAt ?? createdAt : undefined,
      };
    });
  }

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    async function load() {
      try {
        const res = await fetch('/tasks.json');
        if (!res.ok) throw new Error('Failed to load tasks');
        const data = await res.json();
        const normalized = normalizeTasks(data);
        setTasks(normalized.length ? normalized : generateSalesTasks(50));
      } catch (e: any) {
        setError(e?.message ?? 'Failed to load tasks');
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  const derivedSorted = useMemo(() => {
    return sortDerived(tasks.map(withDerived));
  }, [tasks]);

  const metrics = useMemo(() => {
    if (!tasks.length) return INITIAL_METRICS;
    return {
      totalRevenue: computeTotalRevenue(tasks),
      totalTimeTaken: tasks.reduce((s, t) => s + t.timeTaken, 0),
      timeEfficiencyPct: computeTimeEfficiency(tasks),
      revenuePerHour: computeRevenuePerHour(tasks),
      averageROI: computeAverageROI(tasks),
      performanceGrade: computePerformanceGrade(computeAverageROI(tasks)),
    };
  }, [tasks]);

  const addTask = useCallback(
    (
      task: Omit<Task, 'id' | 'createdAt' | 'completedAt'> & { id?: string }
    ) => {
      setTasks(prev => {
        const id = task.id ?? crypto.randomUUID();

        // ✅ ROI-safe
        const timeTaken =
          typeof task.timeTaken === 'number' && task.timeTaken > 0
            ? task.timeTaken
            : 1;

        const createdAt = new Date().toISOString();
        const completedAt = task.status === 'Done' ? createdAt : undefined;

        return [...prev, { ...task, id, timeTaken, createdAt, completedAt }];
      });
    },
    []
  );

  const updateTask = useCallback((id: string, patch: Partial<Task>) => {
    setTasks(prev =>
      prev.map(t =>
        t.id !== id
          ? t
          : {
              ...t,
              ...patch,
              timeTaken:
                patch.timeTaken !== undefined && patch.timeTaken <= 0
                  ? 1
                  : patch.timeTaken ?? t.timeTaken,
              completedAt:
                t.status !== 'Done' && patch.status === 'Done'
                  ? new Date().toISOString()
                  : t.completedAt,
            }
      )
    );
  }, []);

  const deleteTask = useCallback((id: string) => {
    setTasks(prev => {
      const target = prev.find(t => t.id === id) ?? null;
      setLastDeleted(target);
      return prev.filter(t => t.id !== id);
    });
  }, []);

  const undoDelete = useCallback(() => {
    if (!lastDeleted) return;
    setTasks(prev => [...prev, lastDeleted]);
    setLastDeleted(null);
  }, [lastDeleted]);

  const clearLastDeleted = useCallback(() => {
    setLastDeleted(null);
  }, []);

  return {
    tasks,
    loading,
    error,
    derivedSorted,
    metrics,
    lastDeleted,
    addTask,
    updateTask,
    deleteTask,
    undoDelete,
    clearLastDeleted,
  };
}
