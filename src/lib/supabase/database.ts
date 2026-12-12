type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined }

type MemoryRow = {
  id: string
  user_id: string
  title: string
  caption: string | null
  photo_uri: string | null
  video_uri: string | null
  poster_uri: string | null
  memory_date: string | null
  creator_display_name: string | null
  creator_avatar_url: string | null
  created_at: string
  updated_at: string
}

type MemoryInsert = Pick<MemoryRow, 'user_id' | 'title'> &
  Partial<Omit<MemoryRow, 'user_id' | 'title'>>

type ProfileRow = {
  id: string
  email: string | null
  full_name: string | null
  avatar_url: string | null
  gender: string | null
  crush_mood_role: string | null
}

type ProfileInsert = Pick<ProfileRow, 'id'> & Partial<Omit<ProfileRow, 'id'>>

export type Database = {
  public: {
    Tables: {
      memories: {
        Row: MemoryRow
        Insert: MemoryInsert
        Update: Partial<MemoryRow>
        Relationships: []
      }
      user_profiles: {
        Row: ProfileRow
        Insert: ProfileInsert
        Update: Partial<ProfileRow>
        Relationships: []
      }
      crush_relationships: {
        Row: {
          id: string
          user_a_id: string
          user_b_id: string
          status: string
          kind: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: Record<never, never>
    Functions: {
      get_or_create_crush_invite_token_v2: {
        Args: never
        Returns: Json
      }
      preview_crush_invite: {
        Args: { p_token: string }
        Returns: Json
      }
      accept_crush_invite: {
        Args: { p_token: string }
        Returns: Json
      }
    }
  }
}
