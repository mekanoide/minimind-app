import type { Note } from '@@/types/note'
import type { Database } from '@@/types/supabase'

export const useSupabase = () => {
  const supabase = useSupabaseClient<Database>()
  const user = useSupabaseUser()

  const signInWithOTP = async (email: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: window.location.origin
      }
    })

    if (error) throw error
  }

  const getNotes = async () => {
    if (!user.value?.id) throw new Error('No user logged in')

    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('user_id', user.value.id)
      .order('created_at', { ascending: false })

    if (error) throw error
    return data
  }

  const syncNotes = async (notes: Note[]) => {
    if (!user.value?.id) throw new Error('No user logged in')

    const { error } = await supabase
      .from('notes')
      .upsert(notes.map(note => ({
        ...note,
        user_id: user.value?.id
      })))

    if (error) throw error
  }

  const deleteNote = async (id: string) => {
    if (!user.value?.id) throw new Error('No user logged in')

    const { error } = await supabase
      .from('notes')
      .delete()
      .eq('id', id)
      .eq('user_id', user.value.id)
    
    if (error) throw error
  }

  const subscribeToNotes = (callback: (notes: Note[]) => void) => {
    if (!user.value?.id) return

    return supabase
      .channel('notes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notes',
          filter: `user_id=eq.${user.value.id}`
        },
        async () => {
          const notes = await getNotes()
          callback(notes)
        }
      )
      .subscribe()
  }

  return {
    signInWithOTP,
    getNotes,
    syncNotes,
    deleteNote,
    subscribeToNotes
  }
} 