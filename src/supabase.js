import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://klujagzzjrtyoaxhciko.supabase.co'
const supabaseKey = 'sb_publishable_ORFsGOE_3YslT_b-t2pn4w_d09WUYfG'

export const supabase = createClient(supabaseUrl, supabaseKey)
