import { useState, useEffect, useRef, FormEvent, ChangeEvent } from 'react';
import {
  Calendar,
  Bell,
  User,
  Settings,
  Flame,
  Mic,
  MicOff,
  Clock,
  CheckSquare,
  Square,
  AlertTriangle,
  Plus,
  Trash2,
  CheckCircle2,
  ArrowRight,
  Lock,
  Unlock,
  RefreshCw,
  ExternalLink,
  FileText,
  Mail,
  Compass,
  AlertCircle,
  X,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  ListTodo,
  Sparkles,
  Play,
  Pause,
  Check,
  Upload
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Task, Subtask, CalendarEvent, PanicPlan, AppStatus, WeeklyPrepPlan, WeeklyPrepTask, WeeklyPrepTimeBlock } from './types';

// Module-scoped fetch wrapper to safely inject the X-Timezone-Offset header
const fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const headers = new Headers(init?.headers || {});
  if (typeof input === 'string' && input.startsWith('/api')) {
    headers.set('X-Timezone-Offset', String(new Date().getTimezoneOffset()));
  }
  return window.fetch(input, { ...init, headers });
};

export default function App() {
  // Theme & Panic State
  const [isPanicMode, setIsPanicMode] = useState(false);
  const [panicPlan, setPanicPlan] = useState<PanicPlan | null>(null);
  const [isPanicLoading, setIsPanicLoading] = useState(false);
  const [panicLoadingStage, setPanicLoadingStage] = useState('');
  const [selectedTaskForPanic, setSelectedTaskForPanic] = useState<string>('');
  const [panicTimeInput, setPanicTimeInput] = useState<string>('1 hour');
  const [showPanicModal, setShowPanicModal] = useState(false);
  const [activeView, setActiveView] = useState<'dashboard' | 'calendar' | 'weekly-prep'>('dashboard');
  const [zoomedTaskId, setZoomedTaskId] = useState<string | null>(null);
  const [selectedWeekDay, setSelectedWeekDay] = useState<Date | null>(new Date());
  const [startedFromReminder, setStartedFromReminder] = useState<string[]>([]);
  const [panicTab, setPanicTab] = useState<'focus' | 'timeline' | 'breathing' | 'email'>('focus');
  
  // Custom smart assistant states
  const [activeAlarmTask, setActiveAlarmTask] = useState<Task | null>(null);
  const [dismissedAlarms, setDismissedAlarms] = useState<string[]>([]);
  const [fileAnalyzing, setFileAnalyzing] = useState(false);
  const [attachmentNotes, setAttachmentNotes] = useState<string>('');
  const [attachmentDrafts, setAttachmentDrafts] = useState<string[]>([]);
  const [attachmentName, setAttachmentName] = useState<string>('');
  const [reschedulingTaskId, setReschedulingTaskId] = useState<string | null>(null);
  const [showRescheduleModal, setShowRescheduleModal] = useState(false);
  const [newRescheduleDeadline, setNewRescheduleDeadline] = useState('');
  const [reminderLeadTimeInput, setReminderLeadTimeInput] = useState<number>(15);
  const [taskTopic, setTaskTopic] = useState('');

  const [history, setHistory] = useState<Task[]>([]);
  const [isSimpleTask, setIsSimpleTask] = useState(false);
  const [taskTypeState, setTaskTypeState] = useState<'auto' | 'flexible' | 'fixed'>('auto');
  const [weekBaseDate, setWeekBaseDate] = useState<Date>(new Date());

  // Weekly Prep States
  const [weeklyPrepPrompt, setWeeklyPrepPrompt] = useState<string>('');
  const [weeklyPrepPlan, setWeeklyPrepPlan] = useState<WeeklyPrepPlan | null>(null);
  const [isGeneratingWeeklyPrep, setIsGeneratingWeeklyPrep] = useState(false);
  const [selectedUrgentTaskIds, setSelectedUrgentTaskIds] = useState<string[]>([]);
  const [isApplyingWeeklyPrep, setIsApplyingWeeklyPrep] = useState(false);

  // Panic Timer States
  const [panicTimerActive, setPanicTimerActive] = useState(false);
  const [panicTimerSecondsLeft, setPanicTimerSecondsLeft] = useState<number | null>(null);
  const [isPanicListening, setIsPanicListening] = useState(false);

  // Data States
  const [tasks, setTasks] = useState<Task[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [status, setStatus] = useState<AppStatus>({ connectedMode: false });
  const [loading, setLoading] = useState(true);
  const [replanExplanation, setReplanExplanation] = useState<string | null>(null);
  const [isReplanning, setIsReplanning] = useState(false);

  // New Task Form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDeadline, setTaskDeadline] = useState('');
  const [taskDuration, setTaskDuration] = useState<string>('0'); // '0' means AI Estimate
  const [lastScannedTaskTimes, setLastScannedTaskTimes] = useState<Record<string, number>>({});
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [newlyCreatedTask, setNewlyCreatedTask] = useState<Task | null>(null);

  // Voice/Mic Recording
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Voice Assistant states
  const [voiceInput, setVoiceInput] = useState('');
  const [isVoiceProcessing, setIsVoiceProcessing] = useState(false);
  const [voiceResult, setVoiceResult] = useState<any | null>(null);

  // Calendar month/year navigation states
  const [calendarMonth, setCalendarMonth] = useState<number>(new Date().getMonth());
  const [calendarYear, setCalendarYear] = useState<number>(new Date().getFullYear());
  const [calendarSelectedDate, setCalendarSelectedDate] = useState<Date | null>(new Date());

  // Settings & OAuth Configuration Panel
  const [showSettings, setShowSettings] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [isConfiguring, setIsConfiguring] = useState(false);

  // Real-time Clock
  const [currentTime, setCurrentTime] = useState(new Date());

  // Timer States
  const [isTimerActive, setIsTimerActive] = useState(false);
  const [timerTimeLeft, setTimerTimeLeft] = useState<number | null>(null);
  const [timerDuration, setTimerDuration] = useState<number>(1500); // Default 25 minutes
  const [showTimerOptions, setShowTimerOptions] = useState(false);

  // Breathing meditation helpers for calming down in Panic Mode
  const [breathingActive, setBreathingActive] = useState(false);
  const [breathingPhase, setBreathingPhase] = useState<'Inhale' | 'Hold' | 'Exhale' | 'Hold Empty'>('Inhale');
  const [breathingSecondsLeft, setBreathingSecondsLeft] = useState(60);

  useEffect(() => {
    let interval: any = null;
    if (breathingActive) {
      interval = setInterval(() => {
        setBreathingSecondsLeft((prev) => {
          if (prev <= 1) {
            setBreathingActive(false);
            return 60;
          }
          const phaseSec = (60 - prev) % 16;
          if (phaseSec < 4) setBreathingPhase('Inhale');
          else if (phaseSec < 8) setBreathingPhase('Hold');
          else if (phaseSec < 12) setBreathingPhase('Exhale');
          else setBreathingPhase('Hold Empty');
          return prev - 1;
        });
      }, 1000);
    } else {
      setBreathingSecondsLeft(60);
    }
    return () => clearInterval(interval);
  }, [breathingActive]);

  // Play synthetic classy iOS style bell when timer completes
  const playTimerDoneSound = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      
      // Classy chime: dual-tone frequency
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.3, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        osc.start(start);
        osc.stop(start + duration);
      };

      // Play elegant sequential notes (chord)
      const now = audioCtx.currentTime;
      playTone(523.25, now, 0.8); // C5
      playTone(659.25, now + 0.15, 0.8); // E5
      playTone(783.99, now + 0.3, 1.2); // G5
    } catch (e) {
      console.error("Audio beep failed:", e);
    }
  };

  // Play synthetic high-priority alarm siren when auto-panic mode triggers
  const playPanicAlarmSound = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const now = audioCtx.currentTime;
      
      const playChime = (freq: number, start: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.4, start);
        gain.gain.linearRampToValueAtTime(0.2, start + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        osc.start(start);
        osc.stop(start + duration);
      };

      // Play an urgent alarm pattern (high-low dual-tone alerts)
      for (let i = 0; i < 4; i++) {
        playChime(880, now + i * 0.4, 0.35); // high pitch
        playChime(660, now + i * 0.4 + 0.2, 0.35); // lower pitch
      }
    } catch (e) {
      console.error("Audio panic alarm beep failed:", e);
    }
  };

  const formatForDateTimeInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}T12:00`;
  };

  const isSameDay = (d1: Date, d2: Date) => {
    return d1.getFullYear() === d2.getFullYear() &&
           d1.getMonth() === d2.getMonth() &&
           d1.getDate() === d2.getDate();
  };

  const isMeetingTask = (taskTitle: string, taskSubject?: string): boolean => {
    const titleLower = (taskTitle || '').toLowerCase();
    const subjectLower = (taskSubject || '').toLowerCase();
    const meetingKeywords = ['meeting', 'class', 'seminar', 'webinar', 'appointment', 'interview', 'sync', 'call', 'lecture', 'conference', 'session'];
    return meetingKeywords.some(kw => titleLower.includes(kw) || subjectLower.includes(kw));
  };

  const getFilteredTasks = () => {
    const activeTasks = tasks.filter(task => {
      const isCompleted = task.status === 'completed' || task.subtasks.every(s => s.completed);
      return !isCompleted;
    });

    const activeDay = selectedWeekDay || new Date();
    return activeTasks.filter(task => {
      // If task has scheduled start time, filter by that scheduled day
      if (task.scheduledStartTime) {
        const d = new Date(task.scheduledStartTime);
        return isSameDay(d, activeDay);
      }
      // Otherwise, filter by deadline
      if (task.deadline) {
        const d = new Date(task.deadline);
        return isSameDay(d, activeDay);
      }
      // If no schedule and no deadline, only show if activeDay is today (so it doesn't leak to other days)
      return isSameDay(new Date(), activeDay);
    });
  };

  const getDaysInMonthGrid = () => {
    const firstDayOfMonth = new Date(calendarYear, calendarMonth, 1);
    const lastDayOfMonth = new Date(calendarYear, calendarMonth + 1, 0);
    
    // Day of the week of the first day (0 = Sunday, 6 = Saturday)
    const startDayOfWeek = firstDayOfMonth.getDay();
    const totalDays = lastDayOfMonth.getDate();
    
    const days: (Date | null)[] = [];
    
    // Padding for previous month
    for (let i = 0; i < startDayOfWeek; i++) {
      days.push(null);
    }
    
    // Current month days
    for (let i = 1; i <= totalDays; i++) {
      days.push(new Date(calendarYear, calendarMonth, i));
    }
    
    return days;
  };

  // Week Strip Setup
  const getWeekDays = () => {
    const days = [];
    for (let i = -3; i <= 3; i++) {
      const d = new Date(weekBaseDate);
      d.setDate(weekBaseDate.getDate() + i);
      days.push(d);
    }
    return days;
  };
  const weekDays = getWeekDays();

  // Helper to safely fetch and parse JSON with startup-resilience
  const safeFetchJson = async (url: string, init?: RequestInit) => {
    const res = await fetch(url, init);
    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }
    const contentType = res.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      const text = await res.text();
      const trimmed = text.trim();
      if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<')) {
        throw new Error('Received HTML response instead of JSON. Server might still be starting up.');
      }
      try {
        return JSON.parse(trimmed);
      } catch (e) {
        throw new Error('Failed to parse non-JSON response content.');
      }
    }
    return await res.json();
  };

  // Fetch all initial data
  const fetchData = async (retryCount = 0) => {
    try {
      const [statusData, tasksData, eventsData, historyData] = await Promise.all([
        safeFetchJson('/api/status'),
        safeFetchJson('/api/tasks'),
        safeFetchJson('/api/calendar/events'),
        safeFetchJson('/api/tasks/history')
      ]);

      setStatus(statusData);
      setTasks(tasksData);
      setCalendarEvents(eventsData);
      setHistory(historyData);
    } catch (err: any) {
      console.warn('Dashboard fetch attempt failed:', err.message || err);
      // If we received an HTML response or a parser error and we have retries left, retry after a short delay
      if (retryCount < 5 && (err.message?.includes('starting up') || err.message?.includes('parsing') || err.message?.includes('Unexpected token'))) {
        console.log(`Server may be starting up. Retrying fetch in 2s (attempt ${retryCount + 1}/5)...`);
        setTimeout(() => fetchData(retryCount + 1), 2000);
      } else {
        console.error('Error fetching dashboard data:', err);
      }
    } finally {
      if (retryCount === 0) {
        setLoading(false);
      }
    }
  };

  // Sound trigger helper
  const playAlarmChime = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.4, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        osc.start(start);
        osc.stop(start + duration);
      };
      const now = audioCtx.currentTime;
      playTone(440, now, 0.4);
      playTone(660, now + 0.2, 0.4);
      playTone(880, now + 0.4, 0.6);
    } catch (e) {
      console.error(e);
    }
  };

  // Real-time Alarm Checking Effect
  useEffect(() => {
    const isToday = (dateTimeStr: string) => {
      const d = new Date(dateTimeStr);
      const today = new Date();
      return d.getFullYear() === today.getFullYear() &&
             d.getMonth() === today.getMonth() &&
             d.getDate() === today.getDate();
    };

    const checkAlarms = () => {
      const now = Date.now();
      
      for (const t of tasks) {
        if (t.status === 'completed') continue;
        if (dismissedAlarms.includes(t.id)) continue;

        const leadTimeMins = t.reminderLeadTime !== undefined ? t.reminderLeadTime : 15;
        const leadTimeMs = leadTimeMins * 60 * 1000;

        // Check overall scheduled start time
        if (t.scheduledStartTime) {
          if (!isToday(t.scheduledStartTime)) continue; // ONLY today's scheduled tasks!
          const startTimeMs = new Date(t.scheduledStartTime).getTime();
          const timeDiff = startTimeMs - now;
          
          if (timeDiff > -10 * 60 * 1000 && timeDiff <= leadTimeMs) {
            setActiveAlarmTask(t);
            playAlarmChime();
            break; 
          }
        } else {
          // Check individual subtasks
          const soonSubtask = t.subtasks.find(s => {
            if (s.completed || !s.assignedStart) return false;
            if (!isToday(s.assignedStart)) return false; // ONLY today's scheduled tasks!
            const startTimeMs = new Date(s.assignedStart).getTime();
            const timeDiff = startTimeMs - now;
            return (timeDiff > -10 * 60 * 1000 && timeDiff <= leadTimeMs);
          });
          
          if (soonSubtask) {
            setActiveAlarmTask(t);
            playAlarmChime();
            break;
          }
        }
      }
    };

    const interval = setInterval(checkAlarms, 6000); // Check every 6 seconds
    return () => clearInterval(interval);
  }, [tasks, dismissedAlarms]);

  // Missed Time Block & Auto-Panic Scanner Effect
  useEffect(() => {
    const scanTasks = async () => {
      if (tasks.length === 0) return;
      const now = Date.now();

      for (const t of tasks) {
        if (t.status === 'completed' || t.status === 'archived') continue;

        // 1. Check for Auto-Panic condition first (highly critical!)
        if (t.scheduledStartTime && !t.startedAt && t.status !== 'completed' && t.taskType !== 'fixed') {
          const startTimeMs = new Date(t.scheduledStartTime).getTime();
          const delayMs = now - startTimeMs;
          
          const leadTimeMins = t.reminderLeadTime !== undefined ? t.reminderLeadTime : 15;
          const leadTimeMs = leadTimeMins * 60 * 1000;
          const reminderTimeMs = startTimeMs - leadTimeMs;
          const reminderHasGoneOff = now >= reminderTimeMs;
          const allottedTimeHasStarted = now >= startTimeMs;

          // Start panic mode if the task's allotted time starts after the reminder has gone off,
          // or if the task is overdue by 5 minutes.
          const shouldTriggerPanic = (allottedTimeHasStarted && reminderHasGoneOff) || (delayMs >= 5 * 60 * 1000 && delayMs <= 3 * 60 * 60 * 1000);

          if (shouldTriggerPanic) {
            if (!isPanicMode && !isPanicLoading) {
              setIsPanicLoading(true);
              setSelectedTaskForPanic(t.id);
              setPanicLoadingStage('⚠️ CRITICAL TIMELINE DETECTED. PREPARING EMERGENCY PROTOCOL...');
              
              try {
                await fetch(`/api/tasks/${t.id}/mark-started`, { method: 'POST' });
                
                // Optimistically update the local tasks state immediately to prevent re-triggering
                setTasks(prevTasks => prevTasks.map(task => {
                  if (task.id === t.id) {
                    return { ...task, startedAt: new Date().toISOString() };
                  }
                  return task;
                }));
              } catch (e) {
                console.error('Failed to mark task as started on auto panic:', e);
              }

              try {
                const isOverdueTrigger = delayMs >= 5 * 60 * 1000;
                const res = await fetch('/api/panic', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ taskId: t.id, timeLeft: isOverdueTrigger ? '5 minutes overdue' : '1 minute overdue' })
                });

                if (res.ok) {
                  const data = await res.json();
                  setPanicPlan(data);
                  setPanicTimerActive(false);
                  setPanicTimerSecondsLeft(null);
                  setIsPanicMode(true);
                  playPanicAlarmSound(); // Trigger high-priority warning siren!
                  if (isOverdueTrigger) {
                    alert(`🚨 EMERGENCY AUTO-PANIC ACTIVATED: The task "${t.title}" was not started within 5 minutes of its scheduled start time! Entering full-screen focused protocol.`);
                  } else {
                    alert(`🚨 EMERGENCY AUTO-PANIC ACTIVATED: The task "${t.title}" allotted time has started after its reminder went off! Entering full-screen focused protocol.`);
                  }
                }
              } catch (err) {
                console.error('Failed to trigger auto panic:', err);
              } finally {
                setIsPanicLoading(false);
              }
              break; // Stop scanning other tasks once panic mode triggers
            }
          }
        }

        // 2. Check for Missed Time Block condition (if not in panic mode)
        if (!isPanicMode && t.taskType !== 'fixed') {
          let scheduledEndTimeMs = t.scheduledEndTime ? new Date(t.scheduledEndTime).getTime() : 0;
          if (!scheduledEndTimeMs && t.subtasks.length > 0) {
            const lastSubtask = t.subtasks[t.subtasks.length - 1];
            if (lastSubtask.assignedEnd) {
              scheduledEndTimeMs = new Date(lastSubtask.assignedEnd).getTime();
            }
          }

          if (scheduledEndTimeMs && scheduledEndTimeMs < now) {
            const deadlineMs = t.deadline ? new Date(t.deadline).getTime() : 0;

            // Prevent infinite scheduling loops by matching the last processed timestamp
            const lastScanned = lastScannedTaskTimes[t.id] || 0;
            if (now - lastScanned > 60 * 1000) { // Rate-limit to once per minute per task
              setLastScannedTaskTimes(prev => ({ ...prev, [t.id]: now }));

              if (deadlineMs > 0 && deadlineMs < now) {
                // Deadline missed! Ask user for a new deadline
                if (!reschedulingTaskId && !showRescheduleModal) {
                  setReschedulingTaskId(t.id);
                  setNewRescheduleDeadline(formatForDateTimeInput(new Date(Date.now() + 24 * 60 * 60 * 1000)));
                  setShowRescheduleModal(true);
                  alert(`⚠️ Target missed! The deadline for "${t.title}" has crossed. Please select a new deadline to re-allocate your schedule.`);
                }
              } else {
                // Time block missed but deadline still in future -> Auto-reschedule before the deadline!
                try {
                  console.log(`Auto-rescheduling missed time block for task: ${t.title}`);
                  const res = await fetch(`/api/tasks/${t.id}/reschedule`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ reminderLeadTime: reminderLeadTimeInput })
                  });
                  if (res.ok) {
                    fetchData();
                    alert(`⚡ Auto-Schedule Alert: Your missed time block for "${t.title}" has been successfully rescheduled into your next available calendar slot before the deadline!`);
                  }
                } catch (err) {
                  console.error(`Auto-rescheduling failed for task ${t.id}:`, err);
                }
              }
            }
          }
        }
      }
    };

    const scanInterval = setInterval(scanTasks, 10000); // Scan every 10 seconds
    return () => clearInterval(scanInterval);
  }, [tasks, isPanicMode, isPanicLoading, lastScannedTaskTimes, reschedulingTaskId, showRescheduleModal, startedFromReminder]);

  useEffect(() => {
    fetchData();

    // Setup interval for clock
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);

    // Initial check for Speech Recognition availability
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const rec = new SpeechRecognition();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = 'en-US';

      rec.onstart = () => setIsRecording(true);
      rec.onend = () => setIsRecording(false);
      rec.onerror = (e: any) => {
        console.error('Speech recognition error:', e);
        setIsRecording(false);
      };
      rec.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setVoiceInput(transcript);
        handleVoiceCommand(transcript);
      };

      recognitionRef.current = rec;
    }

    return () => clearInterval(timer);
  }, []);

  // Separate countdown timer effect
  useEffect(() => {
    let timerInterval: any = null;
    if (isTimerActive) {
      timerInterval = setInterval(() => {
        setTimerTimeLeft((prev) => {
          if (prev !== null && prev > 1) {
            return prev - 1;
          } else if (prev === 1) {
            setIsTimerActive(false);
            playTimerDoneSound();
            return null; // Immediately revert to live local clock!
          }
          return prev;
        });
      }, 1000);
    }
    return () => {
      if (timerInterval) clearInterval(timerInterval);
    };
  }, [isTimerActive]);

  // Handle Speech Recording
  const toggleRecording = () => {
    if (!recognitionRef.current) {
      alert('Speech recognition is not supported in your browser. Please try Chrome or Safari.');
      return;
    }

    if (isRecording) {
      recognitionRef.current.stop();
    } else {
      recognitionRef.current.start();
    }
  };

  // Panic Mode automated subtask countdown timer
  useEffect(() => {
    let interval: any = null;
    if (panicTimerActive && panicPlan) {
      const activeBlock = panicPlan.actionBlocks.find(b => !b.completed);
      if (!activeBlock) {
        setPanicTimerActive(false);
        setPanicTimerSecondsLeft(null);
        return;
      }

      if (panicTimerSecondsLeft === null) {
        setPanicTimerSecondsLeft(activeBlock.duration * 60);
      }

      interval = setInterval(() => {
        setPanicTimerSecondsLeft((prev) => {
          if (prev === null) {
            return activeBlock.duration * 60 - 1;
          }
          if (prev <= 1) {
            playTimerDoneSound();
            
            // Mark current block completed
            const updatedBlocks = panicPlan.actionBlocks.map(b => {
              if (b.id === activeBlock.id) return { ...b, completed: true };
              return b;
            });
            setPanicPlan({ ...panicPlan, actionBlocks: updatedBlocks });

            const nextBlock = updatedBlocks.find(b => !b.completed);
            if (nextBlock) {
              return nextBlock.duration * 60;
            } else {
              setPanicTimerActive(false);
              return null;
            }
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [panicTimerActive, panicPlan, panicTimerSecondsLeft]);

  const startPanicVoiceListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in your browser. Please try Chrome or Safari.');
      return;
    }
    try {
      const rec = new SpeechRecognition();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onstart = () => setIsPanicListening(true);
      rec.onend = () => setIsPanicListening(false);
      rec.onerror = () => setIsPanicListening(false);
      rec.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript.toLowerCase();
        if (transcript.includes('start') || transcript.includes('begin') || transcript.includes('go')) {
          const firstUncompleted = panicPlan?.actionBlocks.find(b => !b.completed);
          if (firstUncompleted) {
            setPanicTimerSecondsLeft(firstUncompleted.duration * 60);
            setPanicTimerActive(true);
          }
        }
      };
      rec.start();
    } catch (e) {
      console.error(e);
    }
  };

  // Handle attachment file upload and analysis
  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileAnalyzing(true);
    setAttachmentName(file.name);
    
    const reader = new FileReader();
    reader.onload = async () => {
      const base64Data = (reader.result as string).split(',')[1];
      try {
        const response = await fetch('/api/analyze-attachment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileData: base64Data,
            fileName: file.name,
            mimeType: file.type,
            title: taskTitle,
            subject: taskTopic
          })
        });

        if (!response.ok) throw new Error('Failed to analyze attachment');

        const result = await response.json();
        setAttachmentNotes(result.notes || '');
        setAttachmentDrafts(result.drafts || []);
        
        alert(`Attachment "${file.name}" analyzed successfully! Gemini generated actionable notes and breakdown steps.`);
      } catch (err: any) {
        console.error('File analysis error:', err);
        alert('Could not complete document analysis. Standard task creation remains fully available.');
      } finally {
        setFileAnalyzing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  // Adaptive Rescheduling
  const handleAdaptiveReschedule = async (taskId: string, forceNewDeadline?: string) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}/reschedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newDeadline: forceNewDeadline ? new Date(forceNewDeadline).toISOString() : undefined,
          reminderLeadTime: reminderLeadTimeInput
        })
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.requiresNewDeadline) {
          setReschedulingTaskId(taskId);
          setNewRescheduleDeadline(formatForDateTimeInput(new Date(Date.now() + 24 * 60 * 60 * 1000)));
          setShowRescheduleModal(true);
          return;
        }
        throw new Error(data.error || 'Failed to reschedule');
      }

      setShowRescheduleModal(false);
      setReschedulingTaskId(null);
      fetchData();
      alert('Incomplete task successfully rescheduled and synchronized with Google Calendar before the deadline!');
    } catch (err: any) {
      alert(err.message || 'Rescheduling error');
    }
  };

  // Add a task
  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!taskTitle) {
      alert('Please provide a title.');
      return;
    }

    setIsCreatingTask(true);
    setNewlyCreatedTask(null);

    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          title: taskTitle, 
          deadline: taskDeadline ? new Date(taskDeadline).toISOString() : '', 
          simple: isSimpleTask || !taskDeadline,
          subject: taskTopic,
          reminderLeadTime: reminderLeadTimeInput,
          attachmentName: attachmentName,
          aiNotes: attachmentNotes,
          drafts: attachmentDrafts,
          duration: Number(taskDuration),
          taskType: taskTypeState !== 'auto' ? taskTypeState : undefined
        })
      });

      if (!res.ok) throw new Error('Failed to create task');

      const data: Task = await res.json();
      setTaskDuration('0'); // Reset duration state
      setTaskTypeState('auto');
      if (isSimpleTask || !taskDeadline) {
        setTaskTitle('');
        setTaskDeadline('');
        setIsSimpleTask(false);
        setTaskTopic('');
        setReminderLeadTimeInput(15);
        setAttachmentName('');
        setAttachmentNotes('');
        setAttachmentDrafts([]);
        fetchData();
        alert('Mission Task successfully added!');
      } else {
        setNewlyCreatedTask(data);
        setTaskTitle('');
        setTaskDeadline('');
        setTaskTopic('');
        setReminderLeadTimeInput(15);
        setAttachmentName('');
        setAttachmentNotes('');
        setAttachmentDrafts([]);
      }
    } catch (err: any) {
      alert(err.message || 'Error creating task');
    } finally {
      setIsCreatingTask(false);
    }
  };

  // Approve a task's schedule proposed by Gemini/Calendar
  const handleApproveSchedule = async (taskId: string) => {
    try {
      const subtasksToSend = newlyCreatedTask?.id === taskId ? newlyCreatedTask.subtasks : undefined;
      const res = await fetch(`/api/tasks/${taskId}/approve-schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subtasks: subtasksToSend })
      });
      if (!res.ok) throw new Error('Failed to approve schedule');

      setNewlyCreatedTask(null);
      fetchData();
      alert('Schedule Approved! Subtasks have been synched with your Google Calendar.');
    } catch (err: any) {
      alert(err.message || 'Error sync schedule');
    }
  };

  // Toggle Subtask Completion
  const handleToggleSubtask = async (taskId: string, subtaskId: string) => {
    try {
      // Optimistic update
      setTasks(prev =>
        prev.map(t => {
          if (t.id === taskId) {
            const updatedSubtasks = t.subtasks.map(s => {
              if (s.id === subtaskId) return { ...s, completed: !s.completed };
              return s;
            });
            return { ...t, subtasks: updatedSubtasks };
          }
          return t;
        })
      );

      const res = await fetch(`/api/tasks/${taskId}/toggle-subtask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subtaskId })
      });

      if (!res.ok) throw new Error('Failed to toggle subtask');
      fetchData(); // refresh full scores
    } catch (err: any) {
      console.error(err);
      fetchData(); // revert
    }
  };

  // Replan my Day
  const handleReplanDay = async () => {
    setIsReplanning(true);
    setReplanExplanation(null);
    try {
      const res = await fetch('/api/replan', { method: 'POST' });
      if (!res.ok) throw new Error('Failed to replan day');

      const data = await res.json();
      setReplanExplanation(data.explanation);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Error replanning day');
    } finally {
      setIsReplanning(false);
    }
  };

  // Trigger Panic Mode
  const handleTriggerPanic = async () => {
    if (!selectedTaskForPanic) {
      alert('Please select a task to focus on.');
      return;
    }

    setIsPanicLoading(true);
    setPanicLoadingStage('⚠️ CRITICAL LEVEL REACHED. BOOTING FOCUS GRID...');
    setShowPanicModal(false);

    try {
      // Find the task object to check if startedAt is set
      const pTask = tasks.find(t => t.id === selectedTaskForPanic);
      if (pTask && !pTask.startedAt) {
        try {
          await fetch(`/api/tasks/${selectedTaskForPanic}/mark-started`, { method: 'POST' });
        } catch (e) {
          console.error('Failed to mark task as started on manual panic:', e);
        }
      }

      const res = await fetch('/api/panic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: selectedTaskForPanic, timeLeft: panicTimeInput })
      });

      if (!res.ok) throw new Error('Panic Mode setup failed');

      const data: PanicPlan = await res.json();
      setPanicPlan(data);
      
      // Reset any active standard/pomodoro and panic timers
      setIsTimerActive(false);
      setTimerTimeLeft(null);
      setPanicTimerActive(false);
      setPanicTimerSecondsLeft(null);

      // Sequence the loading screens for immersive UX
      await new Promise(resolve => setTimeout(resolve, 850));
      setPanicLoadingStage('⚙️ DEFRAGMENTING SCHEDULE & BYPASSING NON-ESSENTIAL BLOCKS...');
      await new Promise(resolve => setTimeout(resolve, 850));
      setPanicLoadingStage('🧠 OPTIMIZING 15-MINUTE HIGH-INTENSITY ACTION BLOCKS...');
      await new Promise(resolve => setTimeout(resolve, 850));
      setPanicLoadingStage('⚡ RE-ROUTING ATTENTION SPAN TO MAXIMUM FOCUS CAPACITY...');
      await new Promise(resolve => setTimeout(resolve, 850));
      setPanicLoadingStage('🟢 SYSTEM STABILIZED. PREPARE FOR HYPER-FOCUS IMMERSION.');
      await new Promise(resolve => setTimeout(resolve, 600));
      
      setIsPanicMode(true);
    } catch (err: any) {
      alert(err.message || 'Failed to initialize Panic Mode');
    } finally {
      setIsPanicLoading(false);
    }
  };

  // Deactivate Panic Mode
  const handleStandDown = () => {
    setIsPanicMode(false);
    setPanicPlan(null);
  };

  // Generate Weekly Prep
  const handleGenerateWeeklyPrep = async (promptText?: string) => {
    const activePrompt = promptText || weeklyPrepPrompt;
    if (!activePrompt.trim()) {
      alert('Please type or speak about your academic tasks first.');
      return;
    }

    setIsGeneratingWeeklyPrep(true);
    setWeeklyPrepPlan(null);
    setSelectedUrgentTaskIds([]);

    try {
      const res = await fetch('/api/weekly-prep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userPrompt: activePrompt })
      });

      if (!res.ok) {
        throw new Error('Failed to generate weekly preparation plan.');
      }

      const data: WeeklyPrepPlan = await res.json();
      setWeeklyPrepPlan(data);
      
      // Auto select urgent candidates
      const urgentIds = data.tasks.filter(t => t.isUrgentCandidate).map(t => t.id);
      setSelectedUrgentTaskIds(urgentIds);
    } catch (err: any) {
      alert(err.message || 'Error creating weekly prep plan');
    } finally {
      setIsGeneratingWeeklyPrep(false);
    }
  };

  // Apply Weekly Prep
  const handleApplyWeeklyPrep = async () => {
    if (!weeklyPrepPlan) return;
    setIsApplyingWeeklyPrep(true);

    try {
      const res = await fetch('/api/weekly-prep/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tasks: weeklyPrepPlan.tasks,
          timeBlocks: weeklyPrepPlan.timeBlocks,
          selectedUrgentTaskIds
        })
      });

      if (!res.ok) {
        throw new Error('Failed to apply weekly preparation schedule.');
      }

      alert('Awesome! Your academic week has been structured. Study blocks and priority tasks are now scheduled!');
      setWeeklyPrepPlan(null);
      setWeeklyPrepPrompt('');
      setActiveView('dashboard');
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Error scheduling weekly prep');
    } finally {
      setIsApplyingWeeklyPrep(false);
    }
  };

  const handleToggleUrgentTask = (id: string) => {
    setSelectedUrgentTaskIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleUpdateTaskImportance = (taskId: string, importance: 'High' | 'Medium' | 'Low') => {
    if (!weeklyPrepPlan) return;
    const updatedTasks = weeklyPrepPlan.tasks.map(t => {
      if (t.id === taskId) {
        return { ...t, importance };
      }
      return t;
    });
    setWeeklyPrepPlan({
      ...weeklyPrepPlan,
      tasks: updatedTasks
    });
  };

  // Complete entire task from panic mode
  const handleCompleteTaskFromPanic = async () => {
    if (!panicPlan) return;
    try {
      const res = await fetch(`/api/tasks/${panicPlan.taskId}/complete`, {
        method: 'POST'
      });
      if (res.ok) {
        setIsPanicMode(false);
        setPanicPlan(null);
        fetchData();
        alert('Mission Task successfully completed and moved to your history!');
      } else {
        alert('Failed to complete task.');
      }
    } catch (err: any) {
      console.error(err);
      alert('Error completing task.');
    }
  };

  // Toggle Action Block completion in Panic Mode
  const handleToggleActionBlock = (blockId: string) => {
    if (!panicPlan) return;
    const updatedBlocks = panicPlan.actionBlocks.map(b => {
      if (b.id === blockId) return { ...b, completed: !b.completed };
      return b;
    });
    setPanicPlan({ ...panicPlan, actionBlocks: updatedBlocks });
  };

  // Delete Task (Instant, non-blocking)
  const handleDeleteTask = async (id: string) => {
    try {
      const res = await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        fetchData();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Restore task from history
  const handleRestoreTask = async (id: string) => {
    try {
      const res = await fetch(`/api/tasks/${id}/restore`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        fetchData();
        if (data.task) {
          setNewlyCreatedTask(data.task);
          alert(`🔄 Task "${data.task.title}" has been restored to your Mission Tasks! Please review its proposed schedule below.`);
        }
      } else {
        const errData = await res.json();
        alert(errData.error || 'Failed to restore task');
      }
    } catch (e) {
      console.error(e);
      alert('Error restoring task');
    }
  };

  // Delete selective subpart of a task
  const handleDeleteSubpart = async (taskId: string, subtaskId: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;
    const updatedSubtasks = task.subtasks.filter(s => s.id !== subtaskId);
    
    try {
      const res = await fetch(`/api/tasks/${taskId}/approve-schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subtasks: updatedSubtasks })
      });
      if (res.ok) {
        fetchData();
        if (zoomedTaskId === taskId && updatedSubtasks.length === 0) {
          setZoomedTaskId(null);
        }
      } else {
        alert('Failed to sync changes after deleting subpart');
      }
    } catch (e) {
      console.error(e);
      alert('Error deleting subpart');
    }
  };

  // Clear Completed Tasks
  const handleClearCompleted = async () => {
    try {
      const res = await fetch('/api/tasks/clear-completed', { method: 'POST' });
      if (res.ok) {
        fetchData();
        alert('All completed tasks and their calendar events have been successfully cleaned up!');
      } else {
        throw new Error('Failed to clear completed tasks');
      }
    } catch (err: any) {
      alert(err.message || 'Error clearing completed tasks');
    }
  };

  // Google Developers Setup Integration login
  const handleConfigureGoogle = async (e: FormEvent) => {
    e.preventDefault();
    setIsConfiguring(true);

    try {
      const res = await fetch('/api/auth/google/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, clientSecret })
      });

      if (!res.ok) throw new Error('Failed to configure google credentials');

      const data = await res.json();
      // Redirect to authorization URL
      window.top!.location.href = data.authUrl;
    } catch (err: any) {
      alert(err.message || 'Configuration failed');
    } finally {
      setIsConfiguring(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!window.confirm('Disconnect your developer Google account? This will put the app back into Demo Mode.')) return;
    try {
      const res = await fetch('/api/auth/google/disconnect', { method: 'POST' });
      if (res.ok) {
        fetchData();
        setShowSettings(false);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleVoiceCommand = async (textStr: string) => {
    if (!textStr.trim()) return;

    // Automatic timer start in panic mode when user says "start"
    if (isPanicMode && textStr.toLowerCase().trim() === 'start') {
      const firstUncompleted = panicPlan?.actionBlocks.find(b => !b.completed);
      if (firstUncompleted) {
        setTimerTimeLeft(firstUncompleted.duration * 60);
        setIsTimerActive(true);
        setVoiceInput('');
        return;
      }
    }

    setIsVoiceProcessing(true);
    setVoiceResult(null);
    try {
      const res = await fetch('/api/voice-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textStr })
      });
      if (res.ok) {
        const data = await res.json();
        setVoiceResult(data);
        if (data.success) {
          fetchData();
          setVoiceInput('');
        }
      } else {
        alert('Voice assistant could not parse that command. Please try again.');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsVoiceProcessing(false);
    }
  };

  const handleSuggestAnotherWay = async () => {
    if (!panicPlan) return;
    setIsReplanning(true);
    try {
      const res = await fetch('/api/panic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: panicPlan.taskId,
          timeLeft: panicPlan.timeLeft,
          suggestAnotherWay: true
        })
      });
      if (res.ok) {
        setPanicPlan(await res.json());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsReplanning(false);
    }
  };

  const handleApproveVoiceConflict = async (approveAlt: boolean) => {
    if (!voiceResult || !voiceResult.proposedItem) return;
    setIsVoiceProcessing(true);
    try {
      const res = await fetch('/api/voice-assistant/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposedItem: voiceResult.proposedItem,
          suggestedNewStart: approveAlt ? voiceResult.suggestedNewStart : voiceResult.proposedItem.deadline,
          approveAlt
        })
      });
      if (res.ok) {
        fetchData();
        setVoiceResult(null);
        setVoiceInput('');
        alert('Schedule optimized and item saved successfully!');
      } else {
        alert('Failed to save task.');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsVoiceProcessing(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      const res = await fetch(`/api/calendar/events/${id}`, { method: 'DELETE' });
      if (res.ok) {
        fetchData();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Helper date formattings
  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  };

  const getRelativeTimeStr = (isoStr: string) => {
    if (!isoStr) return 'No Hard Deadline';
    const diff = new Date(isoStr).getTime() - Date.now();
    const hrs = Math.round(diff / (1000 * 60 * 60));
    if (hrs < 0) return 'Overdue';
    if (hrs === 0) return 'Within an hour';
    if (hrs < 24) return `In ${hrs} hours`;
    return `In ${Math.round(hrs / 24)} days`;
  };

  // Get active task title for panic mode focus
  const panicTaskObj = tasks.find(t => t.id === (panicPlan?.taskId || selectedTaskForPanic));

  return (
    <div className={`transition-all duration-500 min-h-screen font-sans antialiased text-app-text bg-app-bg select-none ${isPanicMode ? 'panic-mode' : ''}`}>
      {/* Panic Mode Loading Screen */}
      {isPanicLoading && (
        <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-black/85 backdrop-blur-3xl transition-all duration-500">
          <div className="max-w-md w-full px-6 text-center space-y-8 animate-pulse">
            <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-red-600/25 animate-ping" />
              <div className="absolute inset-2 rounded-full bg-red-600/35 animate-pulse" />
              <div className="relative w-16 h-16 rounded-full bg-red-600 flex items-center justify-center text-white shadow-lg shadow-red-600/50">
                <AlertTriangle size={32} className="animate-bounce" />
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="font-display text-2xl font-black text-red-500 tracking-wider uppercase">
                Emergency Triggered
              </h2>
              <div className="h-1.5 w-full bg-neutral-800 rounded-full overflow-hidden">
                <div className="h-full bg-red-500 rounded-full animate-pulse" style={{ width: '100%' }} />
              </div>
            </div>

            {panicTaskObj && (
              <div className="p-4 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 shadow-md">
                <span className="text-[9px] font-mono uppercase text-red-400 tracking-widest block font-bold mb-1">🎯 PANIC MODE TARGET</span>
                <h3 className="text-sm font-bold text-white tracking-tight leading-normal line-clamp-2">{panicTaskObj.title}</h3>
              </div>
            )}

            <div className="p-5 rounded-2xl bg-red-950/40 border border-red-900/40 font-mono text-xs text-red-400 min-h-[60px] flex items-center justify-center tracking-wide leading-relaxed shadow-inner">
              {panicLoadingStage}
            </div>

            <p className="text-[10px] text-neutral-500 font-mono uppercase tracking-widest">
              Securing System Focus Environment...
            </p>
          </div>
        </div>
      )}

      {/* Background Ambience Glows */}
      <div className="absolute top-0 left-0 right-0 h-[500px] bg-radial-gradient from-app-primary/10 to-transparent pointer-events-none z-0" />

      <div className="relative z-10 flex min-h-screen">
        {/* Left Vertical Sidebar */}
        <aside className="w-16 flex flex-col items-center py-6 border-r border-app-border bg-app-surface/40 backdrop-blur-md justify-between">
          <div className="flex flex-col items-center space-y-8">
            {/* Logo */}
            <div 
              onClick={() => setActiveView('dashboard')}
              className="p-3 rounded-xl bg-app-primary/10 text-app-primary hover:scale-105 transition-all cursor-pointer shadow-lg shadow-app-primary/5"
              title="Dashboard"
            >
              <Flame size={24} className="fill-current" />
            </div>

            <nav className="flex flex-col space-y-6">
              <button
                onClick={() => setActiveView(activeView === 'calendar' ? 'dashboard' : 'calendar')}
                className={`p-3 rounded-xl transition-all duration-300 ${
                  activeView === 'calendar' 
                    ? 'bg-app-primary text-white scale-110 shadow-md shadow-app-primary/20' 
                    : 'text-app-text-secondary hover:text-app-text hover:bg-app-card hover:scale-110 active:scale-95'
                }`}
                title="Calendar"
              >
                <Calendar size={20} />
              </button>
              
              <button
                onClick={() => setActiveView(activeView === 'weekly-prep' ? 'dashboard' : 'weekly-prep')}
                className={`p-3 rounded-xl transition-all duration-300 ${
                  activeView === 'weekly-prep' 
                    ? 'bg-app-primary text-white scale-110 shadow-md shadow-app-primary/20' 
                    : 'text-app-text-secondary hover:text-app-text hover:bg-app-card hover:scale-110 active:scale-95'
                }`}
                title="AI Weekly Prep"
              >
                <Sparkles size={20} />
              </button>

              <button onClick={() => setShowSettings(true)} className="p-3 rounded-xl text-app-text-secondary hover:text-app-text hover:bg-app-card hover:scale-110 active:scale-95 transition-all duration-300" title="Setup & Integration Settings">
                <Settings size={20} />
              </button>
            </nav>
          </div>

          <div className="flex flex-col items-center space-y-4">
            {/* Connected Badge Toggle */}
            <button
              onClick={() => setShowSettings(true)}
              className={`p-2.5 rounded-full transition-all duration-300 hover:scale-110 active:scale-90 ${
                status.connectedMode
                  ? 'bg-app-success/15 text-app-success border border-app-success/30'
                  : 'bg-app-warning/15 text-app-warning border border-app-warning/30'
              }`}
              title={status.connectedMode ? `Connected to ${status.email}` : 'Demo Mode (No Google auth configured)'}
            >
              {status.connectedMode ? <Lock size={16} /> : <Unlock size={16} />}
            </button>
          </div>
        </aside>

        {/* Dashboard Main Grid Area */}
        <main className="flex-1 flex flex-col md:flex-row">
          
          {/* TODAY PANEL (Left Area) */}
          <section className="w-full md:w-85 p-6 md:p-8 border-r border-app-border flex flex-col space-y-6 bg-app-surface/20">
            {/* Header / Title */}
            <div>
              <p className="font-mono text-[9px] font-bold text-app-primary uppercase tracking-widest">
                {isPanicMode ? '• CRITICAL TIMELINE' : '• MINDFUL PLANNING'}
              </p>
              <h1 className="font-display text-2xl font-bold mt-1 text-app-text tracking-tight">
                Life Saver
              </h1>
              {/* Status Badge */}
              <div className="mt-2.5 flex items-center space-x-2">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                  status.connectedMode 
                    ? 'bg-app-success/10 text-app-success border-app-success/20' 
                    : 'bg-app-warning/10 text-app-warning border-app-warning/20'
                }`}>
                  {status.connectedMode ? 'Google Active' : 'Demo Active'}
                </span>
                {status.connectedMode && (
                  <span className="text-[10px] text-app-text-secondary truncate max-w-[120px] font-mono" title={status.email}>
                    {status.email}
                  </span>
                )}
              </div>
            </div>

            {/* Bento Header: Date & Task Progress (Mockup inspired) */}
            {(() => {
              const totalSubtasksCount = tasks.reduce((acc, t) => acc + t.subtasks.length, 0);
              const completedSubtasksCount = tasks.reduce((acc, t) => acc + t.subtasks.filter(s => s.completed).length, 0);
              const globalProgress = totalSubtasksCount > 0 
                ? Math.round((completedSubtasksCount / totalSubtasksCount) * 100) 
                : 0;
              
              // SVG circular progress specs
              const radius = 18;
              const circumference = 2 * Math.PI * radius;
              const strokeDashoffset = circumference - (globalProgress / 100) * circumference;

              return (
                <div className="p-5 rounded-3xl bg-app-card border border-app-border shadow-sm flex items-center justify-between hover:scale-[1.01] transition-all duration-300">
                  <div className="flex items-center space-x-4">
                    <div className="font-display text-5xl font-bold text-app-primary leading-none">
                      {currentTime.getDate()}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-app-text">
                        {currentTime.toLocaleDateString('en-US', { weekday: 'long' })}
                      </div>
                      <div className="text-[10px] font-mono text-app-text-secondary uppercase tracking-wider mt-0.5">
                        {currentTime.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
                      </div>
                    </div>
                  </div>

                  {/* Circular completion percentage */}
                  <div className="flex flex-col items-center justify-center relative w-12 h-12">
                    <svg className="w-full h-full transform -rotate-90">
                      {/* Outer trail */}
                      <circle
                        cx="24"
                        cy="24"
                        r={radius}
                        className="stroke-app-accent"
                        strokeWidth="3"
                        fill="transparent"
                      />
                      {/* Active progress */}
                      <circle
                        cx="24"
                        cy="24"
                        r={radius}
                        className="stroke-app-primary transition-all duration-500"
                        strokeWidth="3"
                        fill="transparent"
                        strokeDasharray={circumference}
                        strokeDashoffset={strokeDashoffset}
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="absolute text-[10px] font-mono font-bold text-app-primary">
                      {globalProgress}%
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Dynamic Clock & Timer Widget (Click to turn on Focus Timer) */}
            <div className="flex flex-col space-y-2">
              <div 
                onClick={() => setShowTimerOptions(!showTimerOptions)}
                className="p-5 rounded-3xl bg-app-card border border-app-border hover:border-app-primary/40 shadow-sm hover:shadow-md transition-all duration-300 cursor-pointer relative overflow-hidden group"
              >
                {/* Accent hover glow */}
                <div className="absolute inset-0 bg-app-primary/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                
                <div className="relative z-10">
                  <div className="flex items-center justify-between text-app-text-secondary">
                    <div className="flex items-center space-x-2">
                      <Clock size={14} className={isTimerActive ? "text-app-primary animate-spin" : "text-app-secondary"} style={{ animationDuration: '4s' }} />
                      <span className="font-mono text-[9px] font-bold tracking-wider uppercase">
                        {timerTimeLeft !== null ? 'Focus Timer' : 'Realtime Clock'}
                      </span>
                    </div>
                    <span className="text-[9px] bg-app-primary/10 text-app-primary px-2 py-0.5 rounded-full font-mono font-bold uppercase tracking-wider">
                      {timerTimeLeft !== null ? 'Active' : 'Clock'}
                    </span>
                  </div>

                  {timerTimeLeft !== null ? (
                    <div className="mt-2.5">
                      <div className="font-mono text-3xl font-bold tracking-tight text-app-primary">
                        {Math.floor(timerTimeLeft / 60).toString().padStart(2, '0')}:{(timerTimeLeft % 60).toString().padStart(2, '0')}
                      </div>
                      <div className="text-[10px] text-app-text-secondary mt-1 flex items-center space-x-1 font-medium">
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-app-success animate-ping mr-1" />
                        <span>Focusing... click to manage</span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5">
                      <div className="font-mono text-2xl font-bold tracking-tight text-app-primary">
                        {currentTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                      </div>
                      <div className="text-[10px] text-app-text-secondary mt-1 font-medium font-sans">
                        Click to start a focused sprint
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Timer options panel */}
              <AnimatePresence>
                {showTimerOptions && (
                  <motion.div 
                    initial={{ opacity: 0, y: -8, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, y: -8, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="p-4 rounded-3xl bg-app-surface/40 border border-app-border flex flex-col space-y-3 shadow-sm overflow-hidden"
                  >
                    <p className="text-[9px] font-mono text-app-text-secondary uppercase tracking-wider font-bold">Select Session length</p>
                    
                    {/* Presets Grid */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {[5, 15, 25, 45].map((mins) => (
                        <button
                          key={mins}
                          onClick={(e) => {
                            e.stopPropagation();
                            setTimerDuration(mins * 60);
                            setTimerTimeLeft(mins * 60);
                            setIsTimerActive(true);
                          }}
                          className={`py-1.5 rounded-xl text-[10px] font-bold font-mono transition-all cursor-pointer ${
                            timerTimeLeft !== null && Math.round(timerTimeLeft / 60) === mins
                              ? 'bg-app-primary text-white shadow-sm'
                              : 'bg-app-card hover:bg-app-primary/10 text-app-text-secondary border border-app-border hover:border-app-primary/20'
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>

                    {/* Custom Duration Input */}
                    <div className="flex items-center space-x-1.5 pt-0.5">
                      <input
                        type="number"
                        min="1"
                        max="240"
                        placeholder="Custom mins"
                        id="custom-timer-mins"
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 bg-app-bg border border-app-border/40 rounded-xl px-2.5 py-1 text-[11px] text-app-text focus:outline-none focus:border-app-primary font-mono placeholder:text-app-text-secondary/50"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.stopPropagation();
                            const val = parseInt((e.target as HTMLInputElement).value);
                            if (val > 0) {
                              setTimerDuration(val * 60);
                              setTimerTimeLeft(val * 60);
                              setIsTimerActive(true);
                            }
                          }
                        }}
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const input = document.getElementById('custom-timer-mins') as HTMLInputElement;
                          const val = parseInt(input?.value);
                          if (val > 0) {
                            setTimerDuration(val * 60);
                            setTimerTimeLeft(val * 60);
                            setIsTimerActive(true);
                          } else {
                            alert('Please enter a valid amount of minutes.');
                          }
                        }}
                        className="px-2.5 py-1 rounded-xl bg-app-primary/10 hover:bg-app-primary text-app-primary hover:text-white text-[10px] font-bold border border-app-primary/20 hover:border-app-primary transition-all cursor-pointer"
                      >
                        Set
                      </button>
                    </div>

                    {/* Controls */}
                    <div className="flex items-center space-x-2 pt-1">
                      {timerTimeLeft !== null ? (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsTimerActive(!isTimerActive);
                            }}
                            className={`flex-1 py-1.5 rounded-full text-[10px] font-bold text-white transition-all cursor-pointer ${
                              isTimerActive ? 'bg-app-warning' : 'bg-app-primary'
                            }`}
                          >
                            {isTimerActive ? 'Pause' : 'Resume'}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setTimerTimeLeft(null);
                              setIsTimerActive(false);
                            }}
                            className="px-3 py-1.5 rounded-full bg-app-card border border-app-border text-app-text text-[10px] font-bold hover:bg-app-surface transition-all cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setTimerTimeLeft(1500); // 25m
                            setIsTimerActive(true);
                          }}
                          className="w-full py-1.5 rounded-full bg-app-primary text-white text-[10px] font-bold transition-all shadow-sm hover:shadow cursor-pointer"
                        >
                          Start 25m Session
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Week Strip */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center space-x-1.5">
                   <h3 className="font-mono text-[9px] font-bold text-app-text-secondary uppercase tracking-wider">
                    {weekBaseDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
                  </h3>
                  <div className="flex items-center space-x-1">
                    {/* Month Back */}
                    <button
                      onClick={() => {
                        const newDate = new Date(weekBaseDate);
                        newDate.setMonth(weekBaseDate.getMonth() - 1);
                        setWeekBaseDate(newDate);
                      }}
                      className="px-1 py-0.5 rounded bg-app-card hover:bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text text-[8px] font-mono font-bold cursor-pointer transition-all"
                      title="Previous Month"
                    >
                      M-
                    </button>

                    <button
                      onClick={() => {
                        const newDate = new Date(weekBaseDate);
                        newDate.setDate(weekBaseDate.getDate() - 7);
                        setWeekBaseDate(newDate);
                      }}
                      className="p-0.5 rounded bg-app-card hover:bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text cursor-pointer transition-all"
                      title="Previous Week"
                    >
                      <ChevronLeft size={10} />
                    </button>
                    <button
                      onClick={() => {
                        const newDate = new Date(weekBaseDate);
                        newDate.setDate(weekBaseDate.getDate() + 7);
                        setWeekBaseDate(newDate);
                      }}
                      className="p-0.5 rounded bg-app-card hover:bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text cursor-pointer transition-all"
                      title="Next Week"
                    >
                      <ChevronRight size={10} />
                    </button>

                    {/* Month Forward */}
                    <button
                      onClick={() => {
                        const newDate = new Date(weekBaseDate);
                        newDate.setMonth(weekBaseDate.getMonth() + 1);
                        setWeekBaseDate(newDate);
                      }}
                      className="px-1 py-0.5 rounded bg-app-card hover:bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text text-[8px] font-mono font-bold cursor-pointer transition-all"
                      title="Next Month"
                    >
                      M+
                    </button>

                    <button
                      onClick={() => {
                        setWeekBaseDate(new Date());
                      }}
                      className="px-1 py-0.5 rounded bg-app-card hover:bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text text-[7px] font-bold cursor-pointer transition-all uppercase"
                      title="Reset to today"
                    >
                      Today
                    </button>

                    {/* Choose Any Date Picker */}
                    <div className="relative inline-flex items-center">
                      <input
                        type="date"
                        value={weekBaseDate.toISOString().split('T')[0]}
                        onChange={(e) => {
                          if (e.target.value) {
                            const selected = new Date(e.target.value + 'T12:00:00');
                            setWeekBaseDate(selected);
                            setSelectedWeekDay(selected);
                          }
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                      />
                      <button
                        className="p-1 rounded bg-app-card hover:bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text cursor-pointer transition-all flex items-center justify-center"
                        title="Choose arbitrary date/month"
                      >
                        <Calendar size={10} />
                      </button>
                    </div>
                  </div>
                </div>
                {selectedWeekDay && (
                  <button
                    onClick={() => setSelectedWeekDay(null)}
                    className="text-[9px] font-mono font-bold text-app-primary hover:underline cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
              <div className="grid grid-cols-7 gap-1 bg-app-card/60 p-1.5 rounded-2xl border border-app-border">
                {weekDays.map((day, idx) => {
                  const isSelected = selectedWeekDay && day.toDateString() === selectedWeekDay.toDateString();
                  const isToday = day.toDateString() === currentTime.toDateString();
                  
                  // Count active tasks on this day
                  const dayTasksCount = tasks.filter(t => {
                    const d = new Date(t.deadline);
                    return d.getFullYear() === day.getFullYear() &&
                           d.getMonth() === day.getMonth() &&
                           d.getDate() === day.getDate();
                  }).length;

                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        if (selectedWeekDay && selectedWeekDay.toDateString() === day.toDateString()) {
                          setSelectedWeekDay(null);
                        } else {
                          setSelectedWeekDay(day);
                          setTaskDeadline(formatForDateTimeInput(day));
                        }
                      }}
                      className={`flex flex-col items-center py-2 rounded-xl transition-all cursor-pointer relative ${
                        isSelected
                          ? 'bg-app-primary text-white font-bold shadow-md shadow-app-primary/20 scale-102'
                          : isToday
                          ? 'bg-app-primary/10 text-app-primary border border-app-primary/30 font-bold font-sans'
                          : 'text-app-text-secondary hover:text-app-text hover:bg-app-card/60'
                      }`}
                      title={dayTasksCount > 0 ? `${dayTasksCount} tasks scheduled` : 'No tasks scheduled'}
                    >
                      <span className="text-[8px] uppercase font-mono tracking-widest opacity-80 select-none">
                        {day.toLocaleDateString('en-US', { weekday: 'narrow' })}
                      </span>
                      <span className="text-[11px] mt-0.5 font-semibold select-none">{day.getDate()}</span>
                      {dayTasksCount > 0 && (
                        <span className={`absolute bottom-1 w-1 h-1 rounded-full ${isSelected ? 'bg-white' : 'bg-app-primary'}`} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Upcoming Schedule (Next calendar gaps) */}
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="font-mono text-[9px] font-bold text-app-text-secondary uppercase tracking-wider">Upcoming Events</h3>
                <span className="text-[10px] font-mono text-app-primary font-bold">{calendarEvents.length} items</span>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {calendarEvents.length === 0 ? (
                  <p className="text-[11px] text-app-text-secondary italic">No upcoming events scheduled</p>
                ) : (
                  calendarEvents.slice(0, 5).map((e) => (
                    <div key={e.id} className="group p-3.5 rounded-2xl bg-app-card border border-app-border/80 hover:border-app-primary/35 hover:scale-[1.01] transition-all duration-300 cursor-pointer shadow-xs flex flex-col space-y-1">
                      <div className="flex items-start justify-between">
                        <span className="text-xs font-bold text-app-text line-clamp-1">{e.summary}</span>
                        <div className="flex items-center space-x-1 shrink-0 ml-2">
                          <span className="text-[8px] font-mono bg-app-accent text-app-primary px-1.5 py-0.5 rounded-full font-bold uppercase">
                            {new Date(e.start).toDateString() === currentTime.toDateString() ? 'Today' : 'Soon'}
                          </span>
                          <button
                            onClick={(event) => {
                              event.stopPropagation();
                              handleDeleteEvent(e.id);
                            }}
                            className="p-1 rounded bg-transparent text-app-text-secondary hover:text-app-error hover:bg-app-error/10 transition-colors"
                            title="Delete Event"
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center text-[10px] text-app-text-secondary font-mono">
                        <Clock size={10} className="mr-1 shrink-0 text-app-secondary" />
                        <span>{formatTime(e.start)} - {formatTime(e.end)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* TASKS OR PANIC PLAN PANEL (Center/Right Area) */}
          {activeView === 'calendar' ? (
            <section className="flex-1 p-6 md:p-8 flex flex-col space-y-6">
              {/* Calendar View Header */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-app-text flex items-center">
                    <Calendar className="text-app-primary mr-2.5" size={24} />
                    Strategic Action Calendar
                  </h2>
                  <p className="text-sm text-app-text-secondary">
                    Literal monthly grid view. Click any task to zoom into its checklist subparts.
                  </p>
                </div>
                <button
                  onClick={() => setActiveView('dashboard')}
                  className="px-5 py-2.5 rounded-full border border-app-border bg-app-card hover:bg-app-surface text-app-text text-xs font-bold shadow-md hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 transition-all duration-300 cursor-pointer"
                >
                  ← Back to Dashboard
                </button>
              </div>

              {/* Month/Year Selection Navigation */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-app-card/20 border border-app-border p-4 rounded-3xl">
                <div className="flex items-center space-x-3">
                  <button
                    onClick={() => {
                      if (calendarMonth === 0) {
                        setCalendarMonth(11);
                        setCalendarYear(prev => prev - 1);
                      } else {
                        setCalendarMonth(prev => prev - 1);
                      }
                    }}
                    className="p-2 rounded-xl bg-app-card hover:bg-app-surface border border-app-border text-app-text cursor-pointer transition-all hover:scale-105 active:scale-95"
                    title="Previous Month"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  
                  <span className="text-sm font-bold text-app-text min-w-[140px] text-center font-mono uppercase tracking-wider">
                    {new Date(calendarYear, calendarMonth).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                  </span>

                  <button
                    onClick={() => {
                      if (calendarMonth === 11) {
                        setCalendarMonth(0);
                        setCalendarYear(prev => prev + 1);
                      } else {
                        setCalendarMonth(prev => prev + 1);
                      }
                    }}
                    className="p-2 rounded-xl bg-app-card hover:bg-app-surface border border-app-border text-app-text cursor-pointer transition-all hover:scale-105 active:scale-95"
                    title="Next Month"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <button
                  onClick={() => {
                    const today = new Date();
                    setCalendarMonth(today.getMonth());
                    setCalendarYear(today.getFullYear());
                  }}
                  className="px-4 py-2 rounded-full bg-app-primary/10 hover:bg-app-primary/20 text-app-primary border border-app-primary/20 text-xs font-bold transition-all cursor-pointer"
                >
                  Jump to Today
                </button>
              </div>

              {/* Two-Pane Literal Calendar and Zoom View */}
              <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-6 overflow-hidden min-h-0">
                {/* Left Pane: Literal Monthly Calendar Grid */}
                <div className="lg:col-span-2 flex flex-col bg-app-card/30 border border-app-border rounded-3xl p-5 overflow-y-auto">
                  {/* Grid Headers */}
                  <div className="grid grid-cols-7 gap-2 mb-3 text-center">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                      <span key={d} className="font-mono text-[10px] font-bold uppercase tracking-wider text-app-text-secondary">
                        {d}
                      </span>
                    ))}
                  </div>

                  {/* Grid Cells */}
                  <div className="grid grid-cols-7 gap-2">
                    {getDaysInMonthGrid().map((day, idx) => {
                      if (!day) {
                        return (
                          <div 
                            key={`empty-${idx}`} 
                            className="bg-app-card/5 border border-dashed border-app-border/10 rounded-2xl min-h-[90px] opacity-30" 
                          />
                        );
                      }

                      const dayTasks = tasks.filter(t => {
                        if (!t.deadline) return false;
                        const d = new Date(t.deadline);
                        return isSameDay(d, day);
                      });

                      const isToday = isSameDay(new Date(), day);

                      return (
                        <div
                          key={day.toISOString()}
                          className={`p-2 border rounded-2xl min-h-[100px] flex flex-col transition-all bg-app-card/20 ${
                            isToday 
                              ? 'border-app-primary/60 bg-app-primary/5 shadow-md shadow-app-primary/5' 
                              : 'border-app-border/40 hover:border-app-border/80'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className={`text-xs font-mono font-bold ${
                              isToday 
                                ? 'bg-app-primary text-white w-5 h-5 rounded-full flex items-center justify-center' 
                                : 'text-app-text'
                            }`}>
                              {day.getDate()}
                            </span>
                            {dayTasks.length > 0 && (
                              <span className="w-1.5 h-1.5 rounded-full bg-app-primary animate-pulse" />
                            )}
                          </div>

                          <div className="flex-1 space-y-1.5 overflow-y-auto max-h-[75px] pr-0.5">
                            {dayTasks.map((t) => {
                              const isTaskZoomed = zoomedTaskId === t.id;
                              return (
                                <div
                                  key={t.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setZoomedTaskId(isTaskZoomed ? null : t.id);
                                  }}
                                  className={`px-2 py-1 text-[9px] font-semibold rounded-lg truncate cursor-pointer transition-all border ${
                                    isTaskZoomed
                                      ? 'bg-app-primary text-white border-app-primary shadow-sm'
                                      : 'bg-app-primary/10 text-app-primary border-app-primary/15 hover:bg-app-primary/20'
                                  }`}
                                  title={t.title}
                                >
                                  🎯 {t.title}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Pane: Zoomed Subtasks details drawer */}
                <div className="lg:col-span-1 flex flex-col bg-app-card/40 border border-app-border rounded-3xl p-5 overflow-y-auto">
                  {zoomedTaskId ? (() => {
                    const zoomedTask = tasks.find(t => t.id === zoomedTaskId);
                    if (!zoomedTask) {
                      return (
                        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-app-text-secondary">
                          <AlertCircle className="mb-2 text-app-text-secondary/40" size={32} />
                          <p className="text-xs">Selected task was completed or removed.</p>
                        </div>
                      );
                    }

                    const completedCount = zoomedTask.subtasks.filter(s => s.completed).length;
                    const progress = zoomedTask.subtasks.length > 0 
                      ? Math.round((completedCount / zoomedTask.subtasks.length) * 100) 
                      : 0;

                    return (
                      <div className="space-y-4 flex flex-col h-full">
                        <div className="flex items-center justify-between pb-3.5 border-b border-app-border/60">
                          <div className="flex items-center space-x-2">
                            <span className="text-xs font-bold font-mono px-2 py-0.5 rounded bg-app-primary/10 text-app-primary">
                              Score: {zoomedTask.priorityScore}
                            </span>
                            <span className="text-[10px] font-mono text-app-text-secondary">Zoom Detail</span>
                          </div>
                          <button
                            onClick={() => setZoomedTaskId(null)}
                            className="text-xs font-bold font-mono text-app-text-secondary hover:text-app-text px-2 py-1 rounded bg-app-card/40"
                          >
                            Close
                          </button>
                        </div>

                        <div className="flex items-start justify-between w-full">
                          <div className="min-w-0 flex-1">
                            <h3 className="text-sm font-bold text-app-text tracking-tight leading-snug truncate pr-2">
                              {zoomedTask.title}
                            </h3>
                            <p className="text-[10px] text-app-text-secondary font-mono mt-1">
                              Deadline: {new Date(zoomedTask.deadline).toLocaleString()}
                            </p>
                          </div>
                          <button
                            onClick={() => handleAdaptiveReschedule(zoomedTask.id)}
                            className="flex items-center space-x-1 px-2.5 py-1.5 rounded-xl border border-app-primary/20 bg-app-primary/5 hover:bg-app-primary/15 text-app-primary text-[10px] font-bold transition-all shrink-0 cursor-pointer animate-pulse-slow"
                            title="Reschedule this task"
                          >
                            <RefreshCw size={11} className="mr-0.5" />
                            <span>Reschedule</span>
                          </button>
                        </div>

                        {/* Progress bar */}
                        <div>
                          <div className="flex justify-between text-[10px] font-mono text-app-text-secondary mb-1">
                            <span>Checklist Progress</span>
                            <span>{progress}% ({completedCount}/{zoomedTask.subtasks.length})</span>
                          </div>
                          <div className="w-full bg-app-border/40 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-app-primary h-full transition-all duration-500" style={{ width: `${progress}%` }} />
                          </div>
                        </div>

                        {/* Subtasks timeline list */}
                        <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                          <h4 className="text-[9px] font-bold font-mono text-app-primary uppercase tracking-widest">
                            Subpart Tasks
                          </h4>

                          {zoomedTask.subtasks.length === 0 ? (
                            <p className="text-[11px] text-app-text-secondary italic">No subtasks formulated yet.</p>
                          ) : (
                            zoomedTask.subtasks.map((st) => (
                              <div
                                key={st.id}
                                className={`p-3 rounded-xl border transition-all flex items-center justify-between group ${
                                  st.completed
                                    ? 'bg-app-success/5 border-app-success/15 opacity-60'
                                    : 'bg-app-bg/40 border-app-border/40 hover:border-app-primary/30'
                                }`}
                              >
                                <div 
                                  className="flex items-center space-x-2.5 flex-1 min-w-0"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSubtask(zoomedTask.id, st.id)}
                                    className="shrink-0 text-app-text-secondary cursor-pointer hover:scale-110 active:scale-95 transition-all p-1"
                                    title="Mark complete"
                                  >
                                    {st.completed ? (
                                      <CheckCircle2 size={14} className="text-app-success" />
                                    ) : (
                                      <Square size={14} className="group-hover:text-app-primary transition-all" />
                                    )}
                                  </button>
                                  <div className="truncate flex-1">
                                    <p className={`text-xs font-medium truncate ${st.completed ? 'line-through text-app-text-secondary' : 'text-app-text'}`}>
                                      {st.title}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center space-x-2 shrink-0 ml-2">
                                  <span className="text-[8px] font-mono text-app-text-secondary bg-app-card/60 px-1.5 py-0.5 rounded">
                                    {st.duration}m
                                  </span>
                                  {/* DELETE SUBTASK option to save and sync */}
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteSubpart(zoomedTask.id, st.id);
                                    }}
                                    className="text-app-text-secondary hover:text-app-error p-1 rounded hover:bg-app-card transition-colors"
                                    title="Delete subpart and save/sync"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })() : (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-6 border border-dashed border-app-border rounded-2xl">
                      <Compass className="text-app-text-secondary/30 mb-3" size={36} />
                      <h4 className="text-xs font-bold text-app-text uppercase tracking-wider">Subtask Zoom Lens</h4>
                      <p className="text-[11px] text-app-text-secondary mt-1.5 max-w-[200px] leading-relaxed">
                        Click on any scheduled task in the calendar grid to zoom into its granular action timeline and edit individual subparts.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : activeView === 'weekly-prep' ? (
            <section className="flex-1 p-6 md:p-8 flex flex-col space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-app-text flex items-center">
                    <Sparkles className="text-app-primary mr-2.5 animate-pulse" size={24} />
                    AI Weekly Prep & Academic Planner
                  </h2>
                  <p className="text-sm text-app-text-secondary">
                    Distribute study blocks across your free hours according to subject importance and urgency.
                  </p>
                </div>
                <button
                  onClick={() => setActiveView('dashboard')}
                  className="px-5 py-2.5 rounded-full border border-app-border bg-app-card hover:bg-app-surface text-app-text text-xs font-bold shadow-md hover:shadow-lg transition-all duration-300 cursor-pointer"
                >
                  ← Back to Dashboard
                </button>
              </div>

              {/* Prep content */}
              {!weeklyPrepPlan ? (
                <div className="flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto w-full space-y-6 py-8">
                  <div className="p-6 rounded-3xl bg-app-card border border-app-border/80 shadow-xl w-full space-y-4">
                    <div className="flex items-center space-x-3 mb-2">
                      <div className="p-2.5 rounded-xl bg-app-primary/10 text-app-primary">
                        <Sparkles size={20} />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-app-text">What are your study goals and deadlines this week?</h3>
                        <p className="text-[11px] text-app-text-secondary">Type or speak below. Gemini will scan your calendar free time and allocate blocks.</p>
                      </div>
                    </div>

                    <textarea
                      value={weeklyPrepPrompt}
                      onChange={(e) => setWeeklyPrepPrompt(e.target.value)}
                      placeholder="e.g. I need to study for a Mathematics exam on Wednesday, work on a chemistry report for 3 hours, and review physics problem sets. Block out active hours for these..."
                      className="w-full h-32 p-4 rounded-2xl bg-app-bg border border-app-border focus:border-app-primary/50 text-xs text-app-text placeholder:text-app-text-secondary/60 focus:outline-none focus:ring-0 resize-none transition-all"
                    />

                    <div className="flex items-center justify-between pt-2">
                      <div className="flex items-center space-x-2">
                        {/* Preset Buttons for easy typing */}
                        <button
                          onClick={() => setWeeklyPrepPrompt("Study 4 hours for Calculus integration exam, block 2 hours for Physics homework, and review English literature.")}
                          className="px-3 py-1.5 rounded-xl bg-app-border/20 text-app-text-secondary hover:text-app-text text-[10px] font-medium transition-all"
                        >
                          Math & Physics Exam Prep
                        </button>
                        <button
                          onClick={() => setWeeklyPrepPrompt("Allocate intensive study blocks for Chemistry lab reports and computer science coding projects over my free slots.")}
                          className="px-3 py-1.5 rounded-xl bg-app-border/20 text-app-text-secondary hover:text-app-text text-[10px] font-medium transition-all"
                        >
                          Lab Report & Coding Blocks
                        </button>
                      </div>

                      <button
                        onClick={() => handleGenerateWeeklyPrep()}
                        disabled={isGeneratingWeeklyPrep || !weeklyPrepPrompt.trim()}
                        className="inline-flex items-center px-6 py-2.5 rounded-full bg-app-primary hover:bg-app-primary/90 text-white text-xs font-bold transition-all shadow-md hover:shadow-lg disabled:opacity-50 cursor-pointer"
                      >
                        {isGeneratingWeeklyPrep ? (
                          <>
                            <RefreshCw size={12} className="animate-spin mr-2" />
                            Optimizing Week Gaps...
                          </>
                        ) : (
                          <>
                            <Sparkles size={12} className="mr-2" />
                            Prepare My Week
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Informational Guidance */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full">
                    <div className="p-4 rounded-2xl bg-app-card/30 border border-app-border/50 text-center space-y-1">
                      <Clock size={16} className="mx-auto text-app-primary" />
                      <h4 className="text-[11px] font-bold text-app-text">Gap-detection</h4>
                      <p className="text-[10px] text-app-text-secondary">Scans your existing busy slots & schedules study sessions only in your free hours.</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-app-card/30 border border-app-border/50 text-center space-y-1">
                      <ListTodo size={16} className="mx-auto text-app-secondary" />
                      <h4 className="text-[11px] font-bold text-app-text">Subject importance</h4>
                      <p className="text-[10px] text-app-text-secondary">Distributes study load and prioritizes tasks matching relative weights.</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-app-card/30 border border-app-border/50 text-center space-y-1">
                      <CheckCircle2 size={16} className="mx-auto text-app-success" />
                      <h4 className="text-[11px] font-bold text-app-text">Interactive Check</h4>
                      <p className="text-[10px] text-app-text-secondary">Select urgent tasks, review calendar layouts, and sync with one click.</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col space-y-6 min-h-0">
                  {/* Explanation banner */}
                  <div className="p-4 rounded-2xl bg-app-primary/10 border border-app-primary/20 flex items-start space-x-3">
                    <Sparkles className="text-app-primary shrink-0 mt-0.5" size={16} />
                    <p className="text-xs text-app-text font-medium leading-relaxed">{weeklyPrepPlan.explanation}</p>
                  </div>

                  <div className="flex-1 grid grid-cols-1 lg:grid-cols-5 gap-6 min-h-0 overflow-y-auto pr-1">
                    {/* Left Pane: Proposed Tasks & Importance (2/5 cols) */}
                    <div className="lg:col-span-2 flex flex-col bg-app-card/30 border border-app-border rounded-3xl p-5 space-y-4">
                      <div>
                        <h3 className="text-xs font-bold text-app-text uppercase font-mono tracking-wider text-app-primary">
                          1. Select Urgent Tasks
                        </h3>
                        <p className="text-[11px] text-app-text-secondary mt-1">
                          We flagged potential high-priority study sessions. Check the boxes to confirm which ones are urgent to track closely on your dashboard.
                        </p>
                      </div>

                      <div className="space-y-2.5 overflow-y-auto max-h-[350px] pr-1">
                        {weeklyPrepPlan.tasks.map((task) => {
                          const isSelected = selectedUrgentTaskIds.includes(task.id);
                          return (
                            <div
                              key={task.id}
                              onClick={() => handleToggleUrgentTask(task.id)}
                              className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col space-y-3 ${
                                isSelected
                                  ? 'bg-app-primary/5 border-app-primary/30 shadow-xs'
                                  : 'bg-app-card border-app-border/80 hover:border-app-border'
                              }`}
                            >
                              <div className="flex items-start justify-between">
                                <div className="flex items-start space-x-3 min-w-0">
                                  <div className="mt-0.5 text-app-primary shrink-0">
                                    {isSelected ? (
                                      <CheckSquare size={15} />
                                    ) : (
                                      <Square size={15} />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-app-text truncate">{task.title}</p>
                                    <span className="text-[9px] font-mono text-app-text-secondary mt-1 block">
                                      Subject: <span className="text-app-text font-medium">{task.subject}</span> • Suggested Day: {task.suggestedDay}
                                    </span>
                                  </div>
                                </div>

                                <span className={`text-[8px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 uppercase tracking-wider ${
                                  task.importance === 'High'
                                    ? 'bg-app-error/10 text-app-error'
                                    : task.importance === 'Medium'
                                    ? 'bg-app-warning/10 text-app-warning'
                                    : 'bg-app-success/10 text-app-success'
                                }`}>
                                  {task.importance}
                                </span>
                              </div>

                              {/* Segmented Interactive Priority Selector */}
                              <div className="flex items-center space-x-1 border-t border-app-border/40 pt-2" onClick={(e) => e.stopPropagation()}>
                                <span className="text-[9px] font-mono text-app-text-secondary mr-2">Set Priority:</span>
                                <button
                                  onClick={() => handleUpdateTaskImportance(task.id, 'High')}
                                  className={`px-2 py-0.5 rounded-md text-[8px] font-mono font-bold transition-all ${
                                    task.importance === 'High'
                                      ? 'bg-app-error text-white shadow-xs'
                                      : 'bg-app-card hover:bg-app-surface text-app-text-secondary border border-app-border/60'
                                  }`}
                                >
                                  HIGH
                                </button>
                                <button
                                  onClick={() => handleUpdateTaskImportance(task.id, 'Medium')}
                                  className={`px-2 py-0.5 rounded-md text-[8px] font-mono font-bold transition-all ${
                                    task.importance === 'Medium'
                                      ? 'bg-app-warning text-white shadow-xs'
                                      : 'bg-app-card hover:bg-app-surface text-app-text-secondary border border-app-border/60'
                                  }`}
                                >
                                  MED
                                </button>
                                <button
                                  onClick={() => handleUpdateTaskImportance(task.id, 'Low')}
                                  className={`px-2 py-0.5 rounded-md text-[8px] font-mono font-bold transition-all ${
                                    task.importance === 'Low'
                                      ? 'bg-app-success text-white shadow-xs'
                                      : 'bg-app-card hover:bg-app-surface text-app-text-secondary border border-app-border/60'
                                  }`}
                                >
                                  LOW
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Right Pane: Proposed Study Time Blocks (3/5 cols) */}
                    <div className="lg:col-span-3 flex flex-col bg-app-card/30 border border-app-border rounded-3xl p-5 space-y-4">
                      <div>
                        <h3 className="text-xs font-bold text-app-text uppercase font-mono tracking-wider text-app-secondary">
                          2. Review Scheduled Time-Blocks
                        </h3>
                        <p className="text-[11px] text-app-text-secondary mt-1">
                          Study blocks allocated cleanly during your calendar free times. Hover/scroll to review.
                        </p>
                      </div>

                      <div className="space-y-3 overflow-y-auto max-h-[350px] pr-1">
                        {weeklyPrepPlan.timeBlocks.length === 0 ? (
                          <p className="text-xs text-app-text-secondary italic">No schedule slots were needed for these parameters.</p>
                        ) : (
                          (() => {
                            const getMatchingTask = (block: WeeklyPrepTimeBlock) => {
                              return weeklyPrepPlan.tasks.find(t => 
                                t.subject.toLowerCase().trim() === block.subject.toLowerCase().trim() ||
                                block.subject.toLowerCase().includes(t.subject.toLowerCase()) ||
                                t.subject.toLowerCase().includes(block.subject.toLowerCase())
                              );
                            };

                            const sortedTimeBlocks = [...weeklyPrepPlan.timeBlocks].sort((a, b) => {
                              const taskA = getMatchingTask(a);
                              const taskB = getMatchingTask(b);
                              
                              const impA = taskA ? taskA.importance : 'Low';
                              const impB = taskB ? taskB.importance : 'Low';
                              
                              const isASelected = taskA ? selectedUrgentTaskIds.includes(taskA.id) : false;
                              const isBSelected = taskB ? selectedUrgentTaskIds.includes(taskB.id) : false;
                              
                              const scoreA = (isASelected ? 200 : 0) + (impA === 'High' ? 100 : impA === 'Medium' ? 50 : 0);
                              const scoreB = (isBSelected ? 200 : 0) + (impB === 'High' ? 100 : impB === 'Medium' ? 50 : 0);
                              
                              if (scoreA !== scoreB) {
                                return scoreB - scoreA;
                              }
                              return new Date(`${a.date}T${a.startTime}:00`).getTime() - new Date(`${b.date}T${b.startTime}:00`).getTime();
                            });

                            return sortedTimeBlocks.map((block) => {
                              // Give beautiful color blocks based on subject
                              const colors: Record<string, string> = {
                                math: 'border-l-4 border-l-blue-500 bg-blue-500/5',
                                mathematics: 'border-l-4 border-l-blue-500 bg-blue-500/5',
                                physics: 'border-l-4 border-l-purple-500 bg-purple-500/5',
                                chemistry: 'border-l-4 border-l-emerald-500 bg-emerald-500/5',
                                computer: 'border-l-4 border-l-amber-500 bg-amber-500/5',
                                science: 'border-l-4 border-l-orange-500 bg-orange-500/5',
                                history: 'border-l-4 border-l-red-500 bg-red-500/5',
                                english: 'border-l-4 border-l-pink-500 bg-pink-500/5',
                              };
                              const defaultColor = 'border-l-4 border-l-app-primary bg-app-primary/5';
                              const subjectLower = block.subject.toLowerCase();
                              const matchedColor = Object.keys(colors).find(key => subjectLower.includes(key));
                              const colorClass = matchedColor ? colors[matchedColor] : defaultColor;

                              const blockTask = getMatchingTask(block);
                              const imp = blockTask ? blockTask.importance : 'Low';
                              const isBlockUrgent = blockTask ? selectedUrgentTaskIds.includes(blockTask.id) : false;
                              const isHighPriority = imp === 'High' || isBlockUrgent;

                              return (
                                <div key={block.id} className={`p-4 rounded-2xl border border-app-border/60 ${colorClass} transition-all`}>
                                  <div className="flex items-start justify-between">
                                    <div>
                                      <div className="flex items-center space-x-1.5">
                                        <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-app-primary">
                                          {block.subject}
                                        </span>
                                        {isHighPriority && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm bg-red-500/20 text-red-500 text-[8px] font-mono font-bold uppercase tracking-wider animate-pulse">
                                            🔥 Priority
                                          </span>
                                        )}
                                      </div>
                                      <h4 className="text-xs font-bold text-app-text tracking-tight mt-1">{block.title}</h4>
                                    </div>

                                    <div className="text-right shrink-0">
                                      <span className="text-[10px] font-mono text-app-text font-bold block">
                                        {block.date}
                                      </span>
                                      <span className="text-[9px] font-mono text-app-text-secondary block mt-0.5">
                                        {block.startTime} - {block.endTime}
                                      </span>
                                    </div>
                                  </div>

                                  <p className="text-[10px] text-app-text-secondary mt-2 leading-relaxed">
                                    {block.description}
                                  </p>
                                </div>
                              );
                            });
                          })()
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Review Actions */}
                  <div className="pt-4 border-t border-app-border/60 flex items-center justify-end space-x-3 shrink-0">
                    <button
                      onClick={() => setWeeklyPrepPlan(null)}
                      className="px-5 py-2.5 rounded-full border border-app-border bg-app-card hover:bg-app-surface text-app-text text-xs font-bold shadow-md hover:shadow-lg transition-all duration-300 cursor-pointer"
                    >
                      Re-adjust prompt
                    </button>

                    <button
                      onClick={handleApplyWeeklyPrep}
                      disabled={isApplyingWeeklyPrep}
                      className="inline-flex items-center px-6 py-2.5 rounded-full bg-app-primary hover:bg-app-primary/95 text-white text-xs font-bold transition-all shadow-md hover:shadow-xl disabled:opacity-50 cursor-pointer"
                    >
                      {isApplyingWeeklyPrep ? (
                        <>
                          <RefreshCw size={12} className="animate-spin mr-2" />
                          Scheduling study slots...
                        </>
                      ) : (
                        <>
                          <Check size={12} className="mr-2" />
                          Apply & Sync to Calendar
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </section>
          ) : (
            <section className="flex-1 p-6 md:p-8 flex flex-col space-y-6">
            
            {/* TOP ACTIONS ROW: PANIC & REPLAN */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-app-text">
                  {isPanicMode ? 'Execute Now' : 'DASHBOARD'}
                </h2>
                {isPanicMode && (
                  <p className="text-sm text-app-text-secondary">
                    Mission-critical action blocks generated. Stay focused.
                  </p>
                )}
              </div>

              <div className="flex items-center space-x-3">
                {/* Replan Button */}
                {!isPanicMode && (
                  <button
                    onClick={handleReplanDay}
                    disabled={isReplanning || tasks.length === 0}
                    className="inline-flex items-center px-5 py-2.5 rounded-full border border-app-border bg-app-card/40 hover:bg-app-card text-app-text text-sm font-medium transition-all shadow-md hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 active:scale-95 disabled:opacity-50 duration-300"
                  >
                    <RefreshCw size={15} className={`mr-2 ${isReplanning ? 'animate-spin text-app-primary' : ''}`} />
                    Replan my day
                  </button>
                )}

                {/* Panic Mode / Stand down Toggle */}
                {isPanicMode ? (
                  <button
                    onClick={handleStandDown}
                    className="inline-flex items-center px-6 py-2.5 rounded-full bg-app-primary text-white text-sm font-bold shadow-lg shadow-app-primary/20 hover:shadow-app-primary/40 hover:-translate-y-0.5 hover:scale-105 active:translate-y-0 active:scale-95 transition-all duration-300"
                  >
                    <CheckCircle2 size={16} className="mr-2" />
                    Stand down
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      if (tasks.filter(t => t.status === 'pending').length === 0) {
                        alert('Create a task first before activating Panic Mode.');
                        return;
                      }
                      setSelectedTaskForPanic(tasks.filter(t => t.status === 'pending')[0]?.id || '');
                      setShowPanicModal(true);
                    }}
                    className="inline-flex items-center px-6 py-2.5 rounded-full bg-app-error text-[#FFFDFB] text-sm font-bold shadow-lg shadow-app-error/20 hover:shadow-app-error/40 hover:-translate-y-0.5 hover:scale-105 active:translate-y-0 active:scale-95 transition-all duration-300 animate-pulse"
                  >
                    <Flame size={16} className="mr-2 fill-current animate-bounce" />
                    PANIC MODE
                  </button>
                )}
              </div>
            </div>

            {/* Replan Notification Banner */}
            {replanExplanation && !isPanicMode && (
              <div className="p-4 rounded-xl bg-app-primary/10 border border-app-primary/20 text-app-text flex items-start justify-between">
                <div className="flex space-x-3">
                  <Compass className="text-app-primary shrink-0 mt-0.5" size={18} />
                  <div>
                    <span className="font-semibold text-xs uppercase tracking-wider text-app-primary block font-mono">Day Optimized by Gemini</span>
                    <p className="text-sm text-app-text-secondary mt-1">{replanExplanation}</p>
                  </div>
                </div>
                <button onClick={() => setReplanExplanation(null)} className="text-app-text-secondary hover:text-app-text">
                  <X size={16} />
                </button>
              </div>
            )}

            {/* NORMAL PLAN MODE VS PANIC MODE RENDERING */}
            {!isPanicMode ? (
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 flex-1 min-h-0">
                
                {/* Task Creation and Active Proposed Breakdown */}
                <div className="lg:col-span-2 flex flex-col space-y-6">
                  {/* Task Addition Card */}
                  <div className="p-6 rounded-3xl bg-app-surface/30 border border-app-border shadow-lg hover:shadow-xl hover:scale-[1.01] transition-all duration-300">
                    <h3 className="text-sm font-semibold text-app-text font-mono uppercase tracking-wider mb-4 flex items-center">
                      <Plus size={16} className="text-app-primary mr-1.5" />
                      Add New Task
                    </h3>

                    <form onSubmit={handleCreateTask} className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-app-text-secondary mb-1.5">Task Objective / Subject</label>
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            value={taskTitle}
                            onChange={(e) => setTaskTitle(e.target.value)}
                            placeholder="What do you need to save?"
                            className="w-full bg-app-bg border border-app-border/40 rounded-2xl px-4 py-3.5 text-sm text-app-text focus:outline-none focus:border-app-primary placeholder:text-app-text-secondary/50"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-app-text-secondary mb-1.5">Topic / Topic Goal (e.g. Math Study, Work Report)</label>
                        <input
                          type="text"
                          value={taskTopic}
                          onChange={(e) => setTaskTopic(e.target.value)}
                          placeholder="e.g. Biology, Operations, Finance"
                          className="w-full bg-app-bg border border-app-border/40 rounded-2xl px-4 py-3.5 text-sm text-app-text focus:outline-none focus:border-app-primary placeholder:text-app-text-secondary/50"
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-app-text-secondary mb-1.5">Hard Deadline (Optional)</label>
                          <input
                            type="datetime-local"
                            value={taskDeadline}
                            onChange={(e) => setTaskDeadline(e.target.value)}
                            className="w-full bg-app-bg border border-app-border/40 rounded-2xl px-4 py-3.5 text-xs text-app-text focus:outline-none focus:border-app-primary"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-app-text-secondary mb-1.5">Time Block Duration</label>
                          <select
                            value={taskDuration}
                            onChange={(e) => setTaskDuration(e.target.value)}
                            className="w-full bg-app-bg border border-app-border/40 rounded-2xl px-4 py-3.5 text-xs text-app-text focus:outline-none focus:border-app-primary cursor-pointer"
                          >
                            <option value="0">🤖 AI Estimate (Smart)</option>
                            <option value="15">⏱️ 15 minutes</option>
                            <option value="30">⏱️ 30 minutes</option>
                            <option value="45">⏱️ 45 minutes</option>
                            <option value="60">⏱️ 1 hour</option>
                            <option value="120">⏱️ 2 hours</option>
                            <option value="180">⏱️ 3 hours</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-app-text-secondary mb-1.5">Alert Notification Time</label>
                          <select
                            value={reminderLeadTimeInput}
                            onChange={(e) => setReminderLeadTimeInput(Number(e.target.value))}
                            className="w-full bg-app-bg border border-app-border/40 rounded-2xl px-4 py-3.5 text-xs text-app-text focus:outline-none focus:border-app-primary cursor-pointer"
                          >
                            <option value={5}>5 minutes before</option>
                            <option value={15}>15 minutes before</option>
                            <option value={30}>30 minutes before</option>
                            <option value={60}>1 hour before</option>
                            <option value={120}>2 hours before</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-app-text-secondary mb-1.5">Upload Task Document / Image</label>
                        <div className="relative border-2 border-dashed border-app-border/60 rounded-2xl p-4 text-center hover:border-app-primary transition-colors cursor-pointer flex flex-col items-center justify-center bg-app-bg/50">
                          <input
                            type="file"
                            onChange={handleFileChange}
                            accept="image/*,application/pdf,text/*"
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                          {fileAnalyzing ? (
                            <div className="flex flex-col items-center space-y-2 py-2">
                              <RefreshCw size={24} className="animate-spin text-app-primary" />
                              <span className="text-xs font-semibold text-app-primary">Gemini reading file...</span>
                            </div>
                          ) : attachmentName ? (
                            <div className="flex flex-col items-center space-y-1">
                              <CheckCircle2 size={24} className="text-app-success" />
                              <span className="text-xs font-semibold text-app-text truncate max-w-[220px]">{attachmentName}</span>
                              <span className="text-[10px] text-app-success font-mono font-semibold uppercase tracking-widest mt-1">AI Digest Ready</span>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center space-y-1 py-1">
                              <Upload size={18} className="text-app-text-secondary" />
                              <span className="text-xs font-medium text-app-text">Click/Drag related files</span>
                              <span className="text-[10px] text-app-text-secondary/60">Generate immediate bullet points</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {attachmentNotes && (
                        <div className="p-3.5 rounded-2xl bg-app-primary/10 border border-app-primary/20">
                          <span className="text-[10px] uppercase tracking-wider font-mono font-bold text-app-primary block mb-1">Generated Bullet Points Preview:</span>
                          <p className="text-xs text-app-text-secondary truncate max-w-[300px]">{attachmentNotes}</p>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                        <div>
                          <label className="block text-xs font-medium text-app-text-secondary mb-1.5">Scheduling Strategy Override</label>
                          <select
                            value={taskTypeState}
                            onChange={(e) => setTaskTypeState(e.target.value as any)}
                            className="w-full bg-app-bg border border-app-border/40 rounded-2xl px-4 py-3.5 text-xs text-app-text focus:outline-none focus:border-app-primary cursor-pointer"
                          >
                            <option value="auto">🤖 Auto-Detect (Meeting is fixed, task is flexible)</option>
                            <option value="flexible">🧩 Flexible (AI breakdown & smart reschedule)</option>
                            <option value="fixed">📌 Fixed (Locked block, no displacement/breakdown)</option>
                          </select>
                        </div>
                        <div className="flex items-end pb-3">
                          <div className="flex items-center space-x-2.5">
                            <input
                              type="checkbox"
                              id="is-simple-task-checkbox"
                              checked={isSimpleTask}
                              onChange={(e) => setIsSimpleTask(e.target.checked)}
                              className="rounded border-app-border/40 bg-app-bg text-app-primary focus:ring-0 w-4 h-4 cursor-pointer accent-app-primary"
                            />
                            <label htmlFor="is-simple-task-checkbox" className="text-xs font-medium text-app-text-secondary cursor-pointer select-none">
                              Single task without subtasks (No AI breakdown)
                            </label>
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isCreatingTask}
                        className="w-full py-3.5 px-5 rounded-full bg-app-primary text-white font-bold text-sm shadow-lg shadow-app-primary/20 hover:-translate-y-0.5 hover:scale-102 active:translate-y-0 active:scale-95 transition-all duration-300 flex items-center justify-center disabled:opacity-50 cursor-pointer"
                      >
                        {isCreatingTask ? (
                          <>
                            <RefreshCw size={15} className="animate-spin mr-2" />
                            Creating Task...
                          </>
                        ) : isSimpleTask || !taskDeadline ? (
                          <>
                            <Plus size={16} className="mr-1.5" />
                            Add Task Direct
                          </>
                        ) : (
                          <>
                            <Plus size={16} className="mr-1.5" />
                            Calculate Strategy
                          </>
                        )}
                      </button>
                    </form>
                  </div>

                  {/* Gemini Proposed Schedule Box */}
                  {newlyCreatedTask && (
                    <motion.div
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-6 rounded-3xl bg-app-card/30 border border-app-primary/20 shadow-2xl flex flex-col space-y-4"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <span className="text-[10px] font-mono uppercase text-app-primary tracking-wider font-semibold">Gemini Strategy Proposed</span>
                          <h4 className="text-sm font-bold text-app-text mt-1">{newlyCreatedTask.title}</h4>
                        </div>
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-app-primary/10 text-app-primary border border-app-primary/20 font-mono font-bold">
                          Priority {newlyCreatedTask.priorityScore}
                        </span>
                      </div>

                      {newlyCreatedTask.assistantText ? (
                        <div className="p-4 rounded-2xl bg-app-primary/10 border border-app-primary/25 text-xs text-app-text leading-relaxed whitespace-pre-wrap flex items-start space-x-3 shadow-sm">
                          <div className="p-2 rounded-full bg-app-primary text-white shrink-0">
                            <Sparkles size={14} />
                          </div>
                          <div className="flex-1">
                            <span className="font-semibold text-app-primary block mb-1">Your Personal Assistant</span>
                            <span className="text-app-text-secondary">{newlyCreatedTask.assistantText}</span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-app-text-secondary">
                          Below is an optimized schedule matching your Google Calendar free slots before your deadline:
                        </p>
                      )}

                      <div className="space-y-3">
                        {newlyCreatedTask.subtasks.map((st, i) => (
                          <div key={st.id} className="p-3.5 rounded-2xl bg-app-bg/40 border border-app-border/40 flex flex-col space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-app-text">{i + 1}. {st.title}</span>
                              <div className="flex items-center space-x-1.5">
                                <span className="text-[10px] font-mono text-app-text-secondary bg-app-card/60 px-2 py-0.5 rounded-full">{st.duration}m</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewlyCreatedTask(prev => {
                                      if (!prev) return null;
                                      return {
                                        ...prev,
                                        subtasks: prev.subtasks.filter(s => s.id !== st.id)
                                      };
                                    });
                                  }}
                                  className="text-app-text-secondary hover:text-app-error p-1.5 rounded-full hover:bg-app-error/10 transition-all cursor-pointer"
                                  title="Delete selective subpart"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                            <div className="text-[10px] font-mono text-app-primary/80 flex items-center">
                              <Clock size={10} className="mr-1 shrink-0 text-app-primary" />
                              <span>
                                {st.duration} mins interval
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Proposed Reschedules List */}
                      {newlyCreatedTask.proposedReschedule && newlyCreatedTask.proposedReschedule.length > 0 && (
                        <div className="pt-4 border-t border-app-border/40 space-y-2.5">
                          <span className="text-[10px] font-mono uppercase text-amber-500 tracking-wider font-semibold block">⚠️ Proposed Rescheduling of Existing Tasks</span>
                          <p className="text-[11px] text-app-text-secondary leading-relaxed">
                            To schedule this task before its deadline, the following existing tasks are proposed to shift:
                          </p>
                          <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                            {newlyCreatedTask.proposedReschedule.map((shift: any) => (
                              <div key={shift.id} className="p-3 rounded-2xl bg-amber-500/5 border border-amber-500/15 flex items-center justify-between text-left">
                                <div className="flex-1 min-w-0">
                                  <span className="text-xs font-semibold text-app-text truncate block">{shift.title}</span>
                                  <div className="flex items-center space-x-1.5 text-[9px] font-mono text-app-text-secondary mt-0.5">
                                    <span>Optimized Focus Shift</span>
                                  </div>
                                </div>
                                <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 shrink-0 ml-2">Shifted</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center space-x-2 pt-2">
                        <button
                          onClick={() => handleApproveSchedule(newlyCreatedTask.id)}
                          className="flex-1 py-2.5 px-4 rounded-full bg-app-primary text-white text-xs font-bold shadow-lg shadow-app-primary/25 hover:-translate-y-0.5 hover:scale-105 active:translate-y-0 active:scale-95 transition-all duration-300 cursor-pointer"
                        >
                          Approve & Sync
                        </button>
                        <button
                          onClick={() => setNewlyCreatedTask(null)}
                          className="py-2.5 px-4 rounded-full bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text text-xs font-medium hover:-translate-y-0.5 hover:bg-app-card hover:scale-105 active:translate-y-0 active:scale-95 transition-all duration-300 cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* Main Task List sorted by Priority */}
                <div className="lg:col-span-3 flex flex-col space-y-4 overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <h3 className="font-mono text-xs text-app-text-secondary uppercase tracking-wider">
                      Mission Tasks ({getFilteredTasks().length})
                      {selectedWeekDay && (
                        <span className="ml-1.5 px-2 py-0.5 text-[10px] rounded-full bg-app-primary/10 text-app-primary">
                          {selectedWeekDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </span>
                      )}
                    </h3>
                    <div className="flex items-center space-x-3">
                      {tasks.some(t => t.subtasks.every(s => s.completed) && t.subtasks.length > 0) && (
                        <button
                          onClick={handleClearCompleted}
                          className="text-[10px] font-mono px-3 py-1 rounded-full bg-app-error/10 hover:bg-app-error/20 text-app-error border border-app-error/20 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-300 cursor-pointer font-bold animate-fade-in"
                        >
                          Clear Completed
                        </button>
                      )}
                      <span className="text-[10px] font-mono text-app-text-secondary">Sorted by Priority Score</span>
                    </div>
                  </div>

                  {getFilteredTasks().length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center border border-dashed border-app-border p-12 rounded-2xl text-center">
                      <ListTodo size={40} className="text-app-text-secondary/40 mb-3" />
                      <p className="text-sm font-semibold text-app-text">No tasks matching filter</p>
                      <p className="text-xs text-app-text-secondary mt-1 max-w-xs">
                        {selectedWeekDay 
                          ? `No tasks scheduled on ${selectedWeekDay.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}.` 
                          : 'Define a task above and let Gemini formulate an optimized schedule.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {getFilteredTasks().map((task) => {
                        const completedCount = task.subtasks.filter(s => s.completed).length;
                        const progress = task.subtasks.length > 0 ? Math.round((completedCount / task.subtasks.length) * 100) : 0;
                        
                        // Select border color based on priority
                        let scoreColorClass = 'text-app-success border-app-success/20 bg-app-success/5';
                        let borderClass = 'border-app-border/40';
                        if (task.priorityScore >= 75) {
                          scoreColorClass = 'text-app-error border-app-error/20 bg-app-error/5';
                          borderClass = 'border-app-error/20';
                        } else if (task.priorityScore >= 50) {
                          scoreColorClass = 'text-app-warning border-app-warning/20 bg-app-warning/5';
                          borderClass = 'border-app-warning/20';
                        }

                        return (
                          <div
                            key={task.id}
                            className={`p-6 rounded-3xl bg-app-card/20 border ${borderClass} shadow-lg hover:shadow-2xl hover:scale-[1.01] hover:border-app-primary/20 transition-all duration-300`}
                          >
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex-1">
                                <div className="flex items-center flex-wrap gap-2">
                                  <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${scoreColorClass}`}>
                                    {task.priorityScore} Pts
                                  </span>
                                  {isMeetingTask(task.title, task.subject) ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border border-purple-500/20 bg-purple-500/5 text-purple-400">
                                      📅 Meeting / Sync
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border border-cyan-500/20 bg-cyan-500/5 text-cyan-400">
                                      📝 Work / Assignment
                                    </span>
                                  )}
                                  <span className="text-xs text-app-text-secondary font-mono">
                                    {getRelativeTimeStr(task.deadline)}
                                  </span>
                                </div>
                                <h4 className="text-base font-bold text-app-text mt-2 line-clamp-1">{task.title}</h4>
                                {task.scheduledStartTime && task.scheduledEndTime && (
                                  <div className="flex flex-col space-y-1.5 mt-2.5">
                                    <span className="text-[10px] text-app-text-secondary font-medium">
                                      {isMeetingTask(task.title, task.subject) 
                                        ? "🔔 This meeting starts at/after the scheduled block. Smart alarms are fully active!" 
                                        : "🛡️ Hard deadline priority: guaranteed to complete BEFORE deadline."}
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center space-x-1.5 shrink-0">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    handleAdaptiveReschedule(task.id);
                                  }}
                                  className="text-app-text-secondary hover:text-app-primary p-2 rounded-xl hover:bg-app-card hover:scale-110 active:scale-95 transition-all cursor-pointer"
                                  title="Reschedule task"
                                >
                                  <RefreshCw size={15} />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    handleDeleteTask(task.id);
                                  }}
                                  className="text-app-text-secondary hover:text-app-error p-2 rounded-xl hover:bg-app-card hover:scale-110 active:scale-95 transition-all cursor-pointer"
                                  title="Delete task"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </div>

                            {/* Subtasks Progress bar */}
                            <div className="mt-4 flex items-center space-x-3">
                              <div className="flex-1 bg-app-bg/50 h-1.5 rounded-full overflow-hidden border border-app-border/30">
                                <div className="bg-app-primary h-full rounded-full transition-all duration-500" style={{ width: `${progress}%` }} />
                              </div>
                              <span className="text-[10px] font-mono text-app-text-secondary">{progress}% Done</span>
                            </div>

                            {/* Subtask checklist */}
                            <div className="mt-4 space-y-2 border-t border-app-border/40 pt-4">
                              {task.subtasks.map((st) => (
                                <div
                                  key={st.id}
                                  className="w-full text-left flex items-start space-x-3 p-2.5 rounded-2xl hover:bg-app-card/10 transition-all duration-200 group"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSubtask(task.id, st.id)}
                                    className="shrink-0 mt-0.5 text-app-primary cursor-pointer hover:scale-110 active:scale-95 transition-all p-0.5"
                                    title="Mark complete"
                                  >
                                    {st.completed ? (
                                      <CheckSquare size={16} className="fill-current text-app-primary bg-app-bg" />
                                    ) : (
                                      <Square size={16} className="text-app-text-secondary group-hover:text-app-text" />
                                    )}
                                  </button>
                                  <div className="flex-1 flex flex-col min-w-0">
                                    <span className={`text-xs ${st.completed ? 'line-through text-app-text-secondary' : 'text-app-text font-medium'}`}>
                                      {st.title}
                                    </span>
                                  </div>
                                  <span className="text-[9px] font-mono text-app-text-secondary bg-app-card px-2 py-0.5 rounded-full shrink-0">
                                    {st.duration}m
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4 }}
                className="fixed inset-0 z-[9985] bg-neutral-950 overflow-y-auto flex flex-col p-6 md:p-12 select-none text-neutral-100"
              >
                <div className="max-w-3xl mx-auto w-full flex flex-col space-y-6 flex-1 py-4">
                  {/* CALM LEADERSHIP HEADER */}
                  <div className="text-center py-4 space-y-3 border-b border-neutral-800/60 pb-6 relative">
                    <div className="inline-flex items-center space-x-2 px-3 py-1 bg-neutral-900 border border-neutral-800 rounded-full text-[10px] font-mono uppercase text-neutral-400 tracking-wider">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>Calm Focused Protocol Active</span>
                    </div>
                    <h2 className="text-2xl md:text-3xl font-display font-black tracking-tight text-white">
                      Calm Focus Grid
                    </h2>
                    {panicTaskObj && (
                      <div className="inline-flex items-center space-x-2.5 px-4 py-1.5 bg-neutral-900/80 border border-neutral-800/80 rounded-2xl text-xs text-neutral-300 mt-2">
                        <span className="text-neutral-500 font-mono font-bold text-[10px]">🎯 FOCUS TARGET:</span>
                        <span className="font-bold tracking-wide">{panicTaskObj.title}</span>
                      </div>
                    )}
                    <p className="text-xs text-neutral-400 max-w-md mx-auto leading-relaxed">
                      Breathe. The noise is shut out. We have organized your task into simple, focused intervals. Focus entirely on the active step.
                    </p>
                  </div>

                  {/* MAIN TAB SWITCHER */}
                  {(() => {
                    const firstUncompleted = panicPlan?.actionBlocks.find(b => !b.completed);
                    const completedBlocks = panicPlan?.actionBlocks.filter(b => b.completed) || [];
                    const uncompletedCount = panicPlan?.actionBlocks.filter(b => !b.completed).length || 0;
                    const totalCount = panicPlan?.actionBlocks.length || 0;
                    const percentComplete = totalCount > 0 ? Math.round((completedBlocks.length / totalCount) * 100) : 0;

                    return (
                      <div className="flex flex-col space-y-6 flex-1">
                        <div className="flex flex-wrap items-center justify-center gap-2 border-b border-neutral-900 pb-4">
                          <button
                            onClick={() => setPanicTab('focus')}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                              panicTab === 'focus'
                                ? 'bg-app-primary text-white shadow-lg shadow-app-primary/20'
                                : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800/60'
                            }`}
                          >
                            🎯 Current Step
                          </button>
                          <button
                            onClick={() => setPanicTab('timeline')}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                              panicTab === 'timeline'
                                ? 'bg-app-primary text-white shadow-lg shadow-app-primary/20'
                                : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800/60'
                            }`}
                          >
                            📋 Timeline ({uncompletedCount} left)
                          </button>
                          <button
                            onClick={() => setPanicTab('breathing')}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                              panicTab === 'breathing'
                                ? 'bg-app-primary text-white shadow-lg shadow-app-primary/20'
                                : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800/60'
                            }`}
                          >
                            🫁 Somatic Reset
                          </button>
                          {panicPlan?.draftEmail && (
                            <button
                              onClick={() => setPanicTab('email')}
                              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                                panicTab === 'email'
                                  ? 'bg-app-primary text-white shadow-lg shadow-app-primary/20'
                                  : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800/60'
                              }`}
                            >
                              ✉️ Ask Extension
                            </button>
                          )}
                        </div>

                        {/* ACTIVE TAB CONTENT */}
                        <div className="flex-1">
                          {panicTab === 'focus' && (
                            <div className="space-y-6">
                              {!firstUncompleted ? (
                                <div className="p-8 rounded-3xl bg-emerald-950/20 border border-emerald-900/40 flex flex-col items-center text-center space-y-4 shadow-xl">
                                  <div className="w-16 h-16 rounded-full bg-emerald-900/30 border border-emerald-800 flex items-center justify-center text-emerald-400 text-2xl">
                                    ✓
                                  </div>
                                  <div>
                                    <h4 className="text-lg font-bold text-white">All Action Slots Completed!</h4>
                                    <p className="text-xs text-neutral-400 mt-1 max-w-md">
                                      You successfully cleared all crisis intervals and navigated the bottleneck with composure. Take a deep breath!
                                    </p>
                                  </div>
                                  <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-sm justify-center pt-2">
                                    <button
                                      onClick={handleCompleteTaskFromPanic}
                                      className="w-full sm:flex-1 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                                    >
                                      Complete & Close Task
                                    </button>
                                    <button
                                      onClick={handleStandDown}
                                      className="w-full sm:flex-1 py-2.5 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-bold hover:scale-105 active:scale-95 transition-all cursor-pointer"
                                    >
                                      Return to Dashboard
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="p-6 md:p-8 rounded-3xl bg-neutral-900/60 border border-neutral-800/80 shadow-xl flex flex-col space-y-6 relative overflow-hidden max-w-xl mx-auto">
                                  {/* Header Info */}
                                  <div className="flex items-center justify-between">
                                    <span className="text-[9px] font-mono uppercase bg-neutral-800 border border-neutral-700 text-neutral-300 px-2.5 py-0.5 rounded-full font-bold tracking-wider">
                                      Current Step
                                    </span>
                                    <span className="text-xs font-mono text-neutral-400">
                                      Step {completedBlocks.length + 1} of {totalCount} ({percentComplete}% complete)
                                    </span>
                                  </div>

                                  {/* Step details */}
                                  <div className="space-y-2">
                                    <h3 className="text-lg md:text-xl font-bold text-white tracking-tight leading-snug">
                                      {firstUncompleted.title}
                                    </h3>
                                    <div className="flex items-center space-x-2 text-xs text-neutral-400 font-mono">
                                      <Clock size={12} className="text-neutral-500" />
                                      <span>Duration: {firstUncompleted.duration} mins</span>
                                    </div>
                                  </div>

                                  {/* Progress bar */}
                                  <div className="bg-neutral-950 h-1.5 rounded-full overflow-hidden border border-neutral-800/50 relative">
                                    <div 
                                      className="bg-app-primary h-full rounded-full transition-all duration-500" 
                                      style={{ width: `${percentComplete}%` }} 
                                    />
                                  </div>

                                  {/* Big calming focus timer display */}
                                  <div className="py-6 flex flex-col items-center justify-center bg-neutral-950/50 rounded-2xl border border-neutral-800/50 relative">
                                    {panicTimerActive ? (
                                      <div className="flex flex-col items-center space-y-2">
                                        <div className="flex items-center space-x-2">
                                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                                          <span className="text-[9px] font-mono text-emerald-400 font-bold uppercase tracking-wider">
                                            FOCUSED IMMERSION ACTIVE
                                          </span>
                                        </div>
                                        <span className="text-4xl md:text-5xl font-mono font-black text-white tracking-widest select-all">
                                          {panicTimerSecondsLeft !== null ? (
                                            `${Math.floor(panicTimerSecondsLeft / 60).toString().padStart(2, '0')}:${(panicTimerSecondsLeft % 60).toString().padStart(2, '0')}`
                                          ) : (
                                            '--:--'
                                          )}
                                        </span>
                                        <button
                                          onClick={() => {
                                            setIsTimerActive(false);
                                            setPanicTimerActive(false);
                                          }}
                                          className="mt-3 px-5 py-1.5 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold transition-all cursor-pointer flex items-center space-x-1.5"
                                        >
                                          <Pause size={12} className="fill-current" />
                                          <span>Pause Timer</span>
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="flex flex-col items-center space-y-4">
                                        <span className="text-3xl md:text-4xl font-mono font-black text-neutral-400 tracking-widest">
                                          {firstUncompleted.duration}:00
                                        </span>
                                        <button
                                          onClick={() => {
                                            const durationSecs = firstUncompleted.duration * 60;
                                            setTimerDuration(durationSecs);
                                            setTimerTimeLeft(durationSecs);
                                            setIsTimerActive(true);
                                            setPanicTimerSecondsLeft(durationSecs);
                                            setPanicTimerActive(true);
                                          }}
                                          className="px-6 py-2 rounded-full bg-app-primary hover:bg-app-primary/90 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center cursor-pointer"
                                        >
                                          <Play size={12} className="mr-1.5 fill-current" />
                                          Start {firstUncompleted.duration}-Min Timer
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {/* Gentle Micro-Mantra */}
                                  <div className="p-4 rounded-xl bg-neutral-950/40 border border-neutral-900/50 text-xs text-neutral-400 leading-relaxed italic text-center font-mono">
                                    "Breathe in calm. Exhale action. One step at a time."
                                  </div>

                                  {/* Control Buttons */}
                                  <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                                    <button
                                      onClick={() => {
                                        handleToggleActionBlock(firstUncompleted.id);
                                        setIsTimerActive(false);
                                        setTimerTimeLeft(null);
                                        setPanicTimerActive(false);
                                        setPanicTimerSecondsLeft(null);
                                      }}
                                      className="w-full sm:flex-1 py-2.5 px-4 rounded-full bg-app-primary hover:bg-app-primary/90 text-white font-bold text-xs shadow-md hover:scale-102 transition-all duration-200 flex items-center justify-center cursor-pointer"
                                    >
                                      <Check size={14} className="mr-1.5" />
                                      Step Complete
                                    </button>
                                    <button
                                      onClick={handleSuggestAnotherWay}
                                      disabled={isReplanning}
                                      className="w-full sm:flex-1 py-2.5 px-4 rounded-full border border-neutral-800 bg-neutral-900 hover:bg-neutral-800/80 text-neutral-300 font-bold text-xs shadow-sm transition-all flex items-center justify-center cursor-pointer disabled:opacity-50"
                                    >
                                      <RefreshCw size={11} className={`mr-1.5 ${isReplanning ? 'animate-spin' : ''}`} />
                                      Suggest Another Way
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {panicTab === 'timeline' && (
                            <div className="p-6 rounded-3xl bg-neutral-900/60 border border-neutral-800 shadow-md space-y-4 max-w-xl mx-auto">
                              <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                                <h4 className="font-mono text-[10px] font-bold text-neutral-400 uppercase tracking-widest">
                                  Remaining Critical Timeline
                                </h4>
                                <span className="text-[10px] font-mono text-neutral-400 bg-neutral-950 px-2 py-0.5 rounded-full border border-neutral-800">
                                  {uncompletedCount} intervals remaining
                                </span>
                              </div>

                              <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
                                {panicPlan?.actionBlocks.map((block, idx) => {
                                  const blockStart = new Date(block.startTime);
                                  const isPast = blockStart.getTime() < Date.now();
                                  
                                  return (
                                    <div
                                      key={block.id}
                                      onClick={() => handleToggleActionBlock(block.id)}
                                      className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between cursor-pointer ${
                                        block.completed
                                          ? 'bg-emerald-950/10 border-emerald-900/20 opacity-50'
                                          : isPast
                                          ? 'bg-neutral-900/20 border-neutral-800/40 opacity-70'
                                          : 'bg-neutral-900/80 border-neutral-800 hover:border-neutral-700'
                                      }`}
                                    >
                                      <div className="flex items-center space-x-3">
                                        <div className="shrink-0 text-neutral-400">
                                          {block.completed ? (
                                            <CheckCircle2 size={16} className="text-emerald-500" />
                                          ) : (
                                            <Square size={16} className="hover:text-app-primary" />
                                          )}
                                        </div>
                                        <div>
                                          <h5 className={`text-xs font-bold ${block.completed ? 'line-through text-neutral-500' : 'text-neutral-200'}`}>
                                            {block.title}
                                          </h5>
                                          <span className="text-[9px] font-mono text-neutral-400 uppercase tracking-wider block mt-0.5">
                                            Interval {idx + 1} • {block.duration} mins
                                          </span>
                                        </div>
                                      </div>
                                      {/* No clock times displayed */}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {panicTab === 'breathing' && (
                            <div className="p-6 md:p-8 rounded-3xl bg-neutral-900/60 border border-neutral-800 flex flex-col items-center justify-center text-center space-y-6 max-w-xl mx-auto relative overflow-hidden">
                              <div className="flex items-center space-x-2">
                                <Compass size={16} className="text-app-primary" />
                                <h4 className="text-xs font-bold uppercase tracking-widest text-app-primary font-mono">🫁 Somatic Reset Exercise</h4>
                              </div>
                              
                              {breathingActive ? (
                                <div className="flex flex-col items-center justify-center text-center space-y-4 py-4 w-full">
                                  <div className="relative flex items-center justify-center w-24 h-24">
                                    <div className={`absolute inset-0 rounded-full bg-app-primary/10 border border-app-primary/30 transition-all duration-[3800ms] ease-in-out ${
                                      breathingPhase === 'Inhale' ? 'scale-125 opacity-100' :
                                      breathingPhase === 'Hold' ? 'scale-125 opacity-80' :
                                      breathingPhase === 'Exhale' ? 'scale-95 opacity-40' : 'scale-95 opacity-20'
                                    }`} />
                                    <div className="z-10 font-mono text-[11px] font-bold text-app-primary uppercase tracking-widest text-center">
                                      {breathingPhase}
                                    </div>
                                  </div>
                                  <span className="text-xs font-mono text-neutral-400 mt-2">
                                    {breathingSecondsLeft} seconds remaining
                                  </span>
                                  <button
                                    onClick={() => setBreathingActive(false)}
                                    className="px-4 py-2 rounded-full bg-neutral-950 text-xs text-neutral-300 border border-neutral-800 hover:bg-neutral-900 cursor-pointer font-bold transition-all"
                                  >
                                    Stop Exercise
                                  </button>
                                </div>
                              ) : (
                                <div className="space-y-4 py-4 max-w-sm">
                                  <p className="text-xs text-neutral-400 leading-relaxed">
                                    Feeling high-stress, tight, or overwhelmed? Box breathing instantly resets your nervous system and helps re-center your cognitive focus.
                                  </p>
                                  <button
                                    onClick={() => {
                                      setBreathingActive(true);
                                      setBreathingSecondsLeft(60);
                                    }}
                                    className="w-full py-2.5 px-4 rounded-full border border-neutral-800 bg-neutral-950 hover:bg-neutral-900 text-neutral-200 font-bold text-xs flex items-center justify-center cursor-pointer transition-all"
                                  >
                                    <Clock size={12} className="mr-1.5 text-app-primary" />
                                    Start 1-Min Reset Routine
                                  </button>
                                </div>
                              )}

                              <div className="pt-4 border-t border-neutral-800/60 text-[10px] text-neutral-500 leading-relaxed italic text-center font-mono w-full">
                                "Inhale calm for 4s. Hold for 4s. Exhale tension for 4s. Hold for 4s."
                              </div>
                            </div>
                          )}

                          {panicTab === 'email' && panicPlan?.draftEmail && (
                            <div className="p-6 rounded-3xl bg-neutral-900/60 border border-neutral-800 shadow-md space-y-4 max-w-xl mx-auto">
                              <div className="flex items-center space-x-3 border-b border-neutral-800 pb-3">
                                <div className="p-2 rounded-xl bg-app-primary/10 text-app-primary">
                                  <Mail size={15} />
                                </div>
                                <div>
                                  <h4 className="text-xs font-bold text-white">Professional Extension Request</h4>
                                  <p className="text-[10px] text-neutral-400 mt-0.5">AI-drafted email requesting additional time for this target.</p>
                                </div>
                              </div>
                              
                              <div className="p-4 rounded-xl bg-neutral-950 text-xs font-mono text-neutral-300 leading-relaxed whitespace-pre-wrap select-all max-h-[250px] overflow-y-auto border border-neutral-800">
                                <strong>Subject:</strong> {panicPlan.draftEmail.subject}
                                <br /><br />
                                {panicPlan.draftEmail.body}
                              </div>
                              <div className="flex justify-end pt-2">
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(`Subject: ${panicPlan.draftEmail.subject}\n\n${panicPlan.draftEmail.body}`);
                                    alert('Draft email copied to clipboard successfully!');
                                  }}
                                  className="px-5 py-2.5 rounded-full bg-app-primary hover:bg-app-primary/90 text-white text-xs font-bold shadow-md cursor-pointer transition-all"
                                >
                                  Copy Draft to Clipboard
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Stand down or Emergency exit footer */}
                        <div className="pt-6 border-t border-neutral-900/60 flex items-center justify-center space-x-4">
                          <button
                            onClick={handleStandDown}
                            className="px-6 py-2 rounded-full border border-neutral-800 bg-neutral-900 hover:bg-neutral-800/80 text-neutral-400 hover:text-white text-xs font-bold transition-all cursor-pointer"
                          >
                            🚪 Close Focus Grid
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </motion.div>
            )}
          </section>
          )}
        </main>
      </div>

      {/* SETUP & DEVELOPER OAUTH DRAWER OVERLAY */}
      <AnimatePresence>
        {showSettings && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex justify-end"
          >
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="w-full max-w-md bg-app-surface h-full border-l border-app-border p-6 shadow-2xl flex flex-col justify-between overflow-y-auto"
            >
              <div className="space-y-6 flex-1 pr-1 overflow-y-auto pb-4">
                <div className="flex items-center justify-between pb-4 border-b border-app-border">
                  <div className="flex items-center space-x-2">
                    <Settings className="text-app-primary" size={20} />
                    <h3 className="font-display font-bold text-lg text-app-text">User Profile & Settings</h3>
                  </div>
                  <button onClick={() => setShowSettings(false)} className="text-app-text-secondary hover:text-app-text p-1.5 rounded-lg hover:bg-app-card transition-all">
                    <X size={20} />
                  </button>
                </div>

                {/* User Profile Info Section */}
                <div className="p-4 rounded-2xl border border-app-border bg-app-card/20 flex items-center space-x-3">
                  <div className="w-12 h-12 rounded-full bg-app-primary/10 border border-app-primary/20 flex items-center justify-center text-app-primary">
                    <User size={24} />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-app-text">
                      {status.connectedMode && status.email 
                        ? (status.email.includes('kanak') ? 'Kanak' : status.email.split('@')[0]) 
                        : 'Kanak'}
                    </h4>
                    <p className="text-[10px] font-mono text-app-text-secondary flex items-center space-x-1 mt-0.5">
                      <Mail size={10} className="mr-1" />
                      <span>{status.connectedMode && status.email ? status.email : 'kanak021006@gmail.com (Demo)'}</span>
                    </p>
                  </div>
                </div>

                {/* Task History Section */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-widest text-app-primary font-mono">Task Archive History</h4>
                    <span className="text-[10px] font-mono text-app-text-secondary">{history.length} items</span>
                  </div>
                  
                  {history.length === 0 ? (
                    <div className="p-6 text-center border border-dashed border-app-border rounded-2xl bg-app-card/10">
                      <p className="text-xs text-app-text-secondary font-mono">Archive empty.</p>
                      <p className="text-[10px] text-app-text-secondary/60 mt-1">Completed and deleted tasks will be saved here automatically.</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                      {history.map((hTask) => {
                        const completedCount = hTask.subtasks.filter(s => s.completed).length;
                        const progress = hTask.subtasks.length > 0 ? Math.round((completedCount / hTask.subtasks.length) * 100) : 100;
                        return (
                          <div key={hTask.id} className="p-3 rounded-xl border border-app-border/60 bg-app-card/10 flex items-center justify-between hover:bg-app-card/20 transition-all">
                            <div className="min-w-0 flex-1 mr-3">
                              <p className="text-xs font-semibold text-app-text truncate">{hTask.title}</p>
                              <div className="flex items-center space-x-2 mt-1">
                                <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-mono ${progress === 100 ? 'bg-app-success/15 text-app-success' : 'bg-app-warning/15 text-app-warning'}`}>
                                  {progress === 100 ? 'Completed' : 'Deleted'}
                                </span>
                                <span className="text-[9px] font-mono text-app-text-secondary">
                                  {progress}% done
                                </span>
                              </div>
                            </div>
                            <button
                              onClick={() => handleRestoreTask(hTask.id)}
                              className="px-2.5 py-1 text-[10px] font-mono font-bold rounded-full bg-app-primary/10 hover:bg-app-primary text-app-primary hover:text-white transition-all cursor-pointer border border-app-primary/20"
                            >
                              Restore
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Google Connection Status */}
                <div className="p-4 rounded-xl border border-app-border bg-app-bg/40">
                  <span className="text-[10px] uppercase font-mono tracking-wider text-app-text-secondary font-bold">Integration Mode</span>
                  <div className="flex items-center space-x-3 mt-1.5">
                    <div className={`w-2.5 h-2.5 rounded-full ${status.connectedMode ? 'bg-app-success animate-pulse' : 'bg-app-warning'}`} />
                    <span className="font-bold text-sm text-app-text">
                      {status.connectedMode ? 'Google Sync Live' : 'Demo fallback mode active'}
                    </span>
                  </div>

                  <p className="text-[11px] text-app-text-secondary mt-2 leading-relaxed">
                    {status.connectedMode
                      ? `Syncing Calendar, Sheets & Gmail with: ${status.email}`
                      : 'Credentials are not configured. The application is running seamlessly with sandboxed local mock data and zero-config.'}
                  </p>

                  {status.connectedMode && status.spreadsheetUrl && (
                    <a
                      href={status.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center text-xs font-semibold text-app-primary hover:underline"
                    >
                      <ExternalLink size={12} className="mr-1.5" />
                      View Google Spreadsheet rows
                    </a>
                  )}
                </div>

                {/* Developer Setup Instructions */}
                {!status.connectedMode && (
                  <div className="space-y-4">
                    <h4 className="text-xs font-bold uppercase tracking-widest text-app-primary font-mono">One-Time Google Setup</h4>
                    <p className="text-xs text-app-text-secondary leading-relaxed">
                      Authorize with a Google Workspace account to sync your schedule across Sheets, Calendar & Gmail Drafts.
                    </p>

                    <form onSubmit={handleConfigureGoogle} className="space-y-3">
                      <div>
                        <label className="block text-[10px] font-mono text-app-text-secondary mb-1">Google Client ID</label>
                        <input
                          type="text"
                          value={clientId}
                          onChange={(e) => setClientId(e.target.value)}
                          placeholder="Paste Client ID here"
                          className="w-full bg-app-bg border border-app-border rounded-lg px-3 py-2 text-xs text-app-text focus:outline-none focus:border-app-primary"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-mono text-app-text-secondary mb-1">Google Client Secret</label>
                        <input
                          type="password"
                          value={clientSecret}
                          onChange={(e) => setClientSecret(e.target.value)}
                          placeholder="Paste Client Secret here"
                          className="w-full bg-app-bg border border-app-border rounded-lg px-3 py-2 text-xs text-app-text focus:outline-none focus:border-app-primary"
                          required
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isConfiguring}
                        className="w-full py-2.5 rounded-full bg-app-primary text-white font-bold text-xs shadow-lg shadow-app-primary/25 hover:-translate-y-0.5 hover:scale-102 active:translate-y-0 active:scale-95 transition-all duration-300 flex items-center justify-center disabled:opacity-50 cursor-pointer"
                      >
                        {isConfiguring ? (
                          <>
                            <RefreshCw size={13} className="animate-spin mr-1.5" />
                            Initiating Auth...
                          </>
                        ) : (
                          <>
                            <Lock size={13} className="mr-1.5" />
                            Link Developer Account
                          </>
                        )}
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Disconnect Actions */}
              {status.connectedMode && (
                <div className="pt-4 border-t border-app-border mt-auto">
                  <button
                    onClick={handleDisconnectGoogle}
                    className="w-full py-2.5 rounded-full border border-app-error/40 hover:bg-app-error/10 hover:border-app-error hover:text-app-text-secondary text-app-error text-xs font-bold hover:-translate-y-0.5 hover:scale-102 active:translate-y-0 active:scale-95 transition-all duration-300 cursor-pointer"
                  >
                    Disconnect Google Credentials
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PANIC MODAL - TIME SPECIFICATION */}
      <AnimatePresence>
        {showPanicModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="w-full max-w-sm bg-app-card p-6 rounded-3xl border border-app-error/30 shadow-2xl space-y-4"
            >
              <div className="flex items-center space-x-3 text-app-error">
                <AlertCircle size={24} className="animate-bounce" />
                <h3 className="font-display font-bold text-lg text-app-text">Initialize Panic Routine</h3>
              </div>

              <p className="text-xs text-app-text-secondary leading-relaxed">
                Emergency protocol replaces standard listing with 15-minute survival sprints and registers an unsent extension request draft on Gmail.
              </p>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-app-text-secondary mb-1">Target Task for Focus</label>
                  <select
                    value={selectedTaskForPanic}
                    onChange={(e) => setSelectedTaskForPanic(e.target.value)}
                    className="w-full bg-app-bg border border-app-border rounded-xl px-3 py-2.5 text-xs text-app-text focus:outline-none focus:border-app-primary"
                  >
                    {tasks.filter(t => t.status === 'pending').map((t) => (
                      <option key={t.id} value={t.id}>{t.title}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-app-text-secondary mb-1">How much time is left?</label>
                  <input
                    type="text"
                    value={panicTimeInput}
                    onChange={(e) => setPanicTimeInput(e.target.value)}
                    placeholder="e.g. 45 minutes, 2 hours"
                    className="w-full bg-app-bg border border-app-border rounded-xl px-3 py-2.5 text-xs text-app-text focus:outline-none focus:border-app-primary"
                  />
                </div>
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  onClick={handleTriggerPanic}
                  className="flex-1 py-2.5 rounded-full bg-app-error text-[#FFFDFB] text-xs font-bold shadow-lg shadow-app-error/25 hover:-translate-y-0.5 hover:scale-105 active:translate-y-0 active:scale-95 transition-all duration-300 cursor-pointer"
                >
                  ACTIVATE SPRINT
                </button>
                <button
                  onClick={() => setShowPanicModal(false)}
                  className="py-2.5 px-4 rounded-full bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text text-xs font-medium hover:-translate-y-0.5 hover:bg-app-card hover:scale-105 active:translate-y-0 active:scale-95 transition-all duration-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FULL-SCREEN ALARM REMINDER OVERLAY */}
      <AnimatePresence>
        {activeAlarmTask && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-black/95 backdrop-blur-2xl flex items-center justify-center p-6 text-app-text"
          >
            <motion.div
              initial={{ scale: 0.9, y: 30 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 30 }}
              className="w-full max-w-3xl bg-neutral-900/90 border border-neutral-800 rounded-3xl shadow-2xl p-8 md:p-12 flex flex-col space-y-8 max-h-[90vh] overflow-y-auto relative"
            >
              {/* Alert Ribbon */}
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="relative w-20 h-20 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full bg-app-primary/20 animate-ping" />
                  <div className="absolute inset-2 rounded-full bg-app-primary/30 animate-pulse" />
                  <div className="relative w-14 h-14 rounded-full bg-app-primary flex items-center justify-center text-white shadow-lg shadow-app-primary/50">
                    <Bell size={28} className="animate-bounce" />
                  </div>
                </div>
                
                <span className="text-xs font-bold uppercase tracking-widest font-mono text-app-primary">
                  Smart Assistant Reminder
                </span>
                
                <h2 className="font-display text-3xl font-black tracking-tight text-white">
                  {activeAlarmTask.title}
                </h2>
                
                {activeAlarmTask.subject && (
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-app-primary/10 text-app-primary text-xs font-semibold uppercase tracking-wider font-mono">
                    Topic: {activeAlarmTask.subject}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4">
                {/* Left: Task Breakdown */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-neutral-400 font-mono flex items-center">
                    <ListTodo size={14} className="mr-1.5 text-app-primary" />
                    Task Execution Breakdown
                  </h3>
                  
                  <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2">
                    {activeAlarmTask.subtasks.map((st, i) => (
                      <div key={st.id} className="p-3 rounded-xl bg-neutral-800/40 border border-neutral-800/60 flex items-start space-x-3">
                        <div className="w-5 h-5 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0 text-[10px] font-mono text-neutral-400">
                          {i + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{st.title}</p>
                          <div className="flex items-center space-x-2 mt-1">
                            <span className="text-[10px] font-mono text-neutral-400">{st.duration} mins</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right: AI Bullet Points Summary */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-neutral-400 font-mono flex items-center">
                    <Sparkles size={14} className="mr-1.5 text-app-primary" />
                    📖 Study & Revision Notes
                  </h3>

                  <div className="p-4 rounded-2xl bg-neutral-800/20 border border-neutral-800/50 max-h-[300px] overflow-y-auto text-xs text-neutral-300 leading-relaxed space-y-2 whitespace-pre-wrap">
                    {activeAlarmTask.aiNotes ? (
                      activeAlarmTask.aiNotes
                    ) : (
                      <span className="text-neutral-500 italic">No notes attached. Generate study cards next time by uploading documents to this task.</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Drafts Section if present */}
              {activeAlarmTask.drafts && activeAlarmTask.drafts.length > 0 && (
                <div className="p-4 rounded-2xl bg-neutral-800/10 border border-neutral-800/40 space-y-2">
                  <span className="text-[10px] font-mono font-bold text-app-primary uppercase tracking-widest block">✉️ Task Draft Templates</span>
                  <div className="space-y-2">
                    {activeAlarmTask.drafts.map((draft, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex items-start justify-between">
                        <p className="text-xs text-neutral-300 italic max-h-[80px] overflow-y-auto pr-4 flex-1">{draft}</p>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(draft);
                            alert('Draft template copied to clipboard!');
                          }}
                          className="px-2.5 py-1 text-[9px] font-mono uppercase bg-neutral-800 hover:bg-neutral-700 text-white rounded font-bold cursor-pointer transition-colors"
                        >
                          Copy
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-4 pt-4 border-t border-neutral-800/60 justify-end">
                <button
                  onClick={() => {
                    handleAdaptiveReschedule(activeAlarmTask.id);
                    setDismissedAlarms(prev => [...prev, activeAlarmTask.id]);
                    setActiveAlarmTask(null);
                  }}
                  className="px-6 py-3 rounded-full border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold transition-all cursor-pointer"
                >
                  Reschedule Task
                </button>
                <button
                  onClick={() => {
                    setDismissedAlarms(prev => [...prev, activeAlarmTask.id]);
                    setActiveAlarmTask(null);
                    setTimeout(() => {
                      setDismissedAlarms(prev => prev.filter(id => id !== activeAlarmTask.id));
                    }, 5 * 60 * 1000);
                    alert('Alarm snoozed for 5 minutes.');
                  }}
                  className="px-6 py-3 rounded-full border border-neutral-700 bg-neutral-800/40 hover:bg-neutral-800 text-neutral-400 text-xs font-bold transition-all cursor-pointer"
                >
                  Snooze 5 Mins
                </button>
                <button
                  onClick={async () => {
                    try {
                      await fetch(`/api/tasks/${activeAlarmTask.id}/mark-started`, { method: 'POST' });
                    } catch (e) {
                      console.error('Failed to mark task as started:', e);
                    }
                    setStartedFromReminder(prev => [...prev, activeAlarmTask.id]);
                    setDismissedAlarms(prev => [...prev, activeAlarmTask.id]);
                    setActiveAlarmTask(null);
                    fetchData();
                  }}
                  className="px-8 py-3 rounded-full bg-app-primary hover:bg-app-primary/80 text-white text-xs font-bold transition-all cursor-pointer shadow-lg shadow-app-primary/25"
                >
                  Okay, Let's Start
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ADAPTIVE RESCHEDULING MODAL (FOR OVERDUE/DEADLINE CROSSED) */}
      <AnimatePresence>
        {showRescheduleModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-md z-[9999] flex items-center justify-center p-4 text-app-text"
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="w-full max-w-md bg-app-card p-6 rounded-3xl border border-app-primary/20 shadow-2xl space-y-4"
            >
              <div className="flex items-center space-x-3 text-app-primary">
                <AlertCircle size={24} className="animate-bounce" />
                <h3 className="font-display font-bold text-lg">Reschedule Crossed Deadline</h3>
              </div>

              <p className="text-xs text-app-text-secondary leading-relaxed">
                The current deadline of this task has passed. Please specify a new hard deadline. Gemini will automatically re-allocate your incomplete actions before this new date, skipping overlapping calendar slots!
              </p>

              <div>
                <label className="block text-xs font-medium text-app-text-secondary mb-1">New Hard Deadline</label>
                <input
                  type="datetime-local"
                  value={newRescheduleDeadline}
                  onChange={(e) => setNewRescheduleDeadline(e.target.value)}
                  className="w-full bg-app-bg border border-app-border rounded-xl px-3 py-2.5 text-xs text-app-text focus:outline-none focus:border-app-primary"
                />
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  onClick={() => {
                    if (reschedulingTaskId) {
                      handleAdaptiveReschedule(reschedulingTaskId, newRescheduleDeadline);
                    }
                  }}
                  className="flex-1 py-2.5 rounded-full bg-app-primary text-white text-xs font-bold shadow-lg shadow-app-primary/25 hover:-translate-y-0.5 hover:scale-105 active:translate-y-0 active:scale-95 transition-all duration-300 cursor-pointer"
                >
                  RE-PLAN TASKS
                </button>
                <button
                  onClick={() => {
                    setShowRescheduleModal(false);
                    setReschedulingTaskId(null);
                  }}
                  className="py-2.5 px-4 rounded-full bg-app-surface border border-app-border text-app-text-secondary hover:text-app-text text-xs font-medium hover:-translate-y-0.5 hover:scale-105 active:translate-y-0 active:scale-95 transition-all duration-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
