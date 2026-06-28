export interface Subtask {
  id: string;
  title: string;
  duration: number; // in minutes
  completed: boolean;
  assignedStart?: string; // ISO String
  assignedEnd?: string; // ISO String
  calendarEventId?: string;
}

export interface Task {
  id: string;
  title: string;
  deadline: string; // ISO String
  priorityScore: number; // 0-100
  status: 'pending' | 'completed';
  subtasks: Subtask[];
  lastCalendarEventId?: string;
  
  // Custom smart assistant fields
  subject?: string; // Objective / topic of the task
  attachmentName?: string; // Attachment name if uploaded
  aiNotes?: string; // Generated bullet points / prep list
  reminderLeadTime?: number; // Customized notification trigger time (e.g., 15 minutes before)
  drafts?: string[]; // Generated draft content/prep items in case needed
  scheduledStartTime?: string; // Time block start
  scheduledEndTime?: string; // Time block end
  assistantText?: string; // Warm personal assistant message
  proposedReschedule?: any[]; // Proposed rescheduling details for existing tasks
  taskType?: 'flexible' | 'fixed'; // Meeting or fixed task vs auto-breaking flexible task
  startedAt?: string | null; // Keeps track of when the user marked the task/block as started
}

export interface PanicActionBlock {
  id: string;
  title: string;
  startTime: string; // HH:MM or ISO String
  endTime: string; // HH:MM or ISO String
  duration: number; // usually 15
  completed: boolean;
}

export interface DraftEmail {
  subject: string;
  body: string;
  to?: string;
}

export interface PanicPlan {
  taskId: string;
  timeLeft: string;
  minimumViableVersion: string;
  actionBlocks: PanicActionBlock[];
  draftEmail: DraftEmail;
}

export interface AppStatus {
  connectedMode: boolean;
  email?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
}

export interface CalendarEvent {
  id: string;
  summary: string;
  start: string; // ISO String
  end: string; // ISO String
}

export interface WeeklyPrepTask {
  id: string;
  subject: string;
  title: string;
  estimatedDuration: number; // in minutes
  importance: 'High' | 'Medium' | 'Low';
  suggestedDay: string;
  isUrgentCandidate: boolean;
}

export interface WeeklyPrepTimeBlock {
  id: string;
  subject: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  description: string;
}

export interface WeeklyPrepPlan {
  explanation: string;
  tasks: WeeklyPrepTask[];
  timeBlocks: WeeklyPrepTimeBlock[];
}

