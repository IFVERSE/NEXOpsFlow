import { createClient } from '@/utils/supabase/server';
import { serverSupabaseConfig } from '@/utils/supabase/config';
import { cookies } from 'next/headers';

export default async function Page() {
  if (!serverSupabaseConfig()) return <p>Supabase is unavailable.</p>;

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data: todos, error } = await supabase.from('todos').select('id, name');

  if (error) return <p role="alert">Could not load todos.</p>;
  if (!todos.length) return <p>No todos found.</p>;

  return (
    <ul>
      {todos.map((todo) => (
        <li key={todo.id}>{todo.name}</li>
      ))}
    </ul>
  );
}
