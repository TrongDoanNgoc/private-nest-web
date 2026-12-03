export type CrushRole = 'male' | 'female'

export type UserProfile = {
  id: string
  email: string | null
  fullName: string | null
  avatarUrl: string | null
  gender: string | null
  crushRole: CrushRole | null
}

export type PairRelationship = {
  id: string
  userId: string
  partnerId: string
  status: string
}

export type PartnerProfile = {
  id: string
  fullName: string | null
  email: string | null
  avatarUrl: string | null
}
