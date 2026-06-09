import fs from 'node:fs/promises';
import path from 'node:path';
import seedData from '../data/tasks.json';

export interface User {
  id: string;
  email: string;
  name: string;
  picture: string;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  category: string;
  priority: 'low' | 'medium' | 'high';
  completed: boolean;
}

export interface DbSchema {
  users: Record<string, User>;
  tasks: Task[];
}

const isNetlify = !!process.env.NETLIFY;
const dbPath = isNetlify ? '/tmp/tasks.json' : path.resolve('src/data/tasks.json');

// Default Seed Tasks specific to a user
const defaultTasks = (userId: string): Task[] => [
  { id: '1', userId, title: 'Review design specs for TaskFlow Pro layout', category: 'work', priority: 'high', completed: false },
  { id: '2', userId, title: 'Buy premium coffee beans', category: 'personal', priority: 'low', completed: false },
  { id: '3', userId, title: 'Complete a 40-minute cardio run', category: 'wellness', priority: 'medium', completed: true },
  { id: '4', userId, title: 'Audit UI styling against Apple DESIGN.md guidelines', category: 'work', priority: 'high', completed: false }
];

async function ensureDbExists() {
  try {
    await fs.mkdir(path.dirname(dbPath), { recursive: true });
    const fileContent = await fs.readFile(dbPath, 'utf-8');
    const parsed = JSON.parse(fileContent);

    // If it's a flat array (old schema), perform migration
    if (Array.isArray(parsed)) {
      const migratedSchema: DbSchema = {
        users: {},
        tasks: parsed.map(task => ({
          ...task,
          userId: task.userId || 'system-default'
        }))
      };
      await fs.writeFile(dbPath, JSON.stringify(migratedSchema, null, 2), 'utf-8');
    }
  } catch {
    // File doesn't exist or is invalid JSON
    await fs.writeFile(dbPath, JSON.stringify(seedData, null, 2), 'utf-8');
  }
}

async function readDb(): Promise<DbSchema> {
  await ensureDbExists();
  const data = await fs.readFile(dbPath, 'utf-8');
  return JSON.parse(data);
}

async function writeDb(db: DbSchema): Promise<void> {
  await ensureDbExists();
  await fs.writeFile(dbPath, JSON.stringify(db, null, 2), 'utf-8');
}

// User-specific DB operations

export async function saveUser(user: User): Promise<void> {
  const db = await readDb();
  db.users[user.id] = user;
  
  // If user has no tasks yet, seed default tasks for them
  const userTasksExist = db.tasks.some(t => t.userId === user.id);
  if (!userTasksExist) {
    db.tasks.push(...defaultTasks(user.id));
  }
  
  await writeDb(db);
}

export async function getUser(userId: string): Promise<User | null> {
  const db = await readDb();
  return db.users[userId] || null;
}

export async function getUserTasks(userId: string): Promise<Task[]> {
  const db = await readDb();
  return db.tasks.filter(t => t.userId === userId);
}

export async function addUserTask(userId: string, taskData: Omit<Task, 'id' | 'userId' | 'completed'>): Promise<Task> {
  const db = await readDb();
  const newTask: Task = {
    id: Date.now().toString(),
    userId,
    title: taskData.title,
    category: taskData.category,
    priority: taskData.priority,
    completed: false
  };
  db.tasks.push(newTask);
  await writeDb(db);
  return newTask;
}

export async function updateUserTask(userId: string, taskId: string, updates: Partial<Omit<Task, 'id' | 'userId'>>): Promise<Task | null> {
  const db = await readDb();
  const task = db.tasks.find(t => t.id === taskId && t.userId === userId);
  if (!task) return null;

  if (updates.title !== undefined) task.title = updates.title;
  if (updates.category !== undefined) task.category = updates.category;
  if (updates.priority !== undefined) task.priority = updates.priority;
  if (updates.completed !== undefined) task.completed = updates.completed;

  await writeDb(db);
  return task;
}

export async function deleteUserTask(userId: string, taskId: string): Promise<boolean> {
  const db = await readDb();
  const initialCount = db.tasks.length;
  db.tasks = db.tasks.filter(t => !(t.id === taskId && t.userId === userId));
  const deleted = db.tasks.length < initialCount;
  if (deleted) {
    await writeDb(db);
  }
  return deleted;
}

export async function clearCompletedUserTasks(userId: string): Promise<number> {
  const db = await readDb();
  const initialCount = db.tasks.length;
  db.tasks = db.tasks.filter(t => !(t.userId === userId && t.completed));
  const clearedCount = initialCount - db.tasks.length;
  if (clearedCount > 0) {
    await writeDb(db);
  }
  return clearedCount;
}
