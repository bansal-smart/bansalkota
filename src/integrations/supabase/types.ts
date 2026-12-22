export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      achievement_posters: {
        Row: {
          caption: string
          created_at: string
          id: string
          image_url: string
          is_active: boolean
          sort_order: number
          updated_at: string
        }
        Insert: {
          caption: string
          created_at?: string
          id?: string
          image_url: string
          is_active?: boolean
          sort_order?: number
          updated_at?: string
        }
        Update: {
          caption?: string
          created_at?: string
          id?: string
          image_url?: string
          is_active?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      active_sessions: {
        Row: {
          created_at: string
          device_label: string | null
          last_seen: string
          session_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_label?: string | null
          last_seen?: string
          session_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_label?: string | null
          last_seen?: string
          session_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      alumni_submissions: {
        Row: {
          address: string | null
          admin_notes: string | null
          batch_year: number | null
          city: string | null
          college_joined: string | null
          company: string | null
          course_program: string | null
          created_at: string
          current_position: string | null
          email: string
          exam: string | null
          father_name: string | null
          full_name: string
          id: string
          linkedin_url: string | null
          phone: string | null
          photo_url: string | null
          published_topper_id: string | null
          rank_label: string | null
          registered_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          selection_year: string | null
          source_registration_id: number | null
          status: string
          story: string
          stream_taken: string | null
          updated_at: string
          verified: boolean
        }
        Insert: {
          address?: string | null
          admin_notes?: string | null
          batch_year?: number | null
          city?: string | null
          college_joined?: string | null
          company?: string | null
          course_program?: string | null
          created_at?: string
          current_position?: string | null
          email: string
          exam?: string | null
          father_name?: string | null
          full_name: string
          id?: string
          linkedin_url?: string | null
          phone?: string | null
          photo_url?: string | null
          published_topper_id?: string | null
          rank_label?: string | null
          registered_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          selection_year?: string | null
          source_registration_id?: number | null
          status?: string
          story: string
          stream_taken?: string | null
          updated_at?: string
          verified?: boolean
        }
        Update: {
          address?: string | null
          admin_notes?: string | null
          batch_year?: number | null
          city?: string | null
          college_joined?: string | null
          company?: string | null
          course_program?: string | null
          created_at?: string
          current_position?: string | null
          email?: string
          exam?: string | null
          father_name?: string | null
          full_name?: string
          id?: string
          linkedin_url?: string | null
          phone?: string | null
          photo_url?: string | null
          published_topper_id?: string | null
          rank_label?: string | null
          registered_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          selection_year?: string | null
          source_registration_id?: number | null
          status?: string
          story?: string
          stream_taken?: string | null
          updated_at?: string
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "alumni_submissions_published_topper_id_fkey"
            columns: ["published_topper_id"]
            isOneToOne: false
            referencedRelation: "toppers"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_centre_visibility: {
        Row: {
          batch_id: string
          centre_id: string
          created_at: string
        }
        Insert: {
          batch_id: string
          centre_id: string
          created_at?: string
        }
        Update: {
          batch_id?: string
          centre_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_centre_visibility_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "course_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_centre_visibility_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      blog_posts: {
        Row: {
          author_id: string | null
          author_name: string | null
          category_id: string | null
          content_html: string
          cover_image_url: string | null
          created_at: string
          excerpt: string | null
          id: string
          published_at: string | null
          seo_description: string | null
          seo_title: string | null
          slug: string
          sort_order: number
          status: string
          tags: string[]
          title: string
          updated_at: string
          view_count: number
        }
        Insert: {
          author_id?: string | null
          author_name?: string | null
          category_id?: string | null
          content_html?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          published_at?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          sort_order?: number
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
          view_count?: number
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          category_id?: string | null
          content_html?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          published_at?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          sort_order?: number
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
          view_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "blog_posts_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "blog_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      books: {
        Row: {
          author: string | null
          class_level: string | null
          cover_url: string | null
          created_at: string
          created_by: string | null
          description: string | null
          discount_percent: number | null
          id: string
          is_published: boolean
          original_price: number | null
          price: number
          slug: string
          sort_order: number
          stock: number
          subject: string | null
          tags: string[] | null
          target_exam: string | null
          title: string
          updated_at: string
        }
        Insert: {
          author?: string | null
          class_level?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_percent?: number | null
          id?: string
          is_published?: boolean
          original_price?: number | null
          price?: number
          slug: string
          sort_order?: number
          stock?: number
          subject?: string | null
          tags?: string[] | null
          target_exam?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          author?: string | null
          class_level?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_percent?: number | null
          id?: string
          is_published?: boolean
          original_price?: number | null
          price?: number
          slug?: string
          sort_order?: number
          stock?: number
          subject?: string | null
          tags?: string[] | null
          target_exam?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      boost_page_content: {
        Row: {
          content: Json
          created_at: string
          id: string
          updated_at: string
        }
        Insert: {
          content?: Json
          created_at?: string
          id: string
          updated_at?: string
        }
        Update: {
          content?: Json
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      boost_registrations: {
        Row: {
          admit_card_number: string | null
          amount: number
          cf_order_id: string | null
          cf_payment_session_id: string | null
          city: string | null
          class_level: string
          created_at: string
          date_of_birth: string | null
          email: string
          exam_mode: string | null
          exam_slot: string | null
          full_name: string
          id: string
          notes: string | null
          paid_at: string | null
          parent_name: string | null
          parent_phone: string | null
          payment_ref: string | null
          payment_status: string
          phone: string
          preferred_centre_id: string | null
          preferred_centre_label: string | null
          school_name: string | null
          state: string | null
          status: string
          target_exam: string
          updated_at: string
          whatsapp: string | null
        }
        Insert: {
          admit_card_number?: string | null
          amount?: number
          cf_order_id?: string | null
          cf_payment_session_id?: string | null
          city?: string | null
          class_level: string
          created_at?: string
          date_of_birth?: string | null
          email: string
          exam_mode?: string | null
          exam_slot?: string | null
          full_name: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          payment_ref?: string | null
          payment_status?: string
          phone: string
          preferred_centre_id?: string | null
          preferred_centre_label?: string | null
          school_name?: string | null
          state?: string | null
          status?: string
          target_exam: string
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          admit_card_number?: string | null
          amount?: number
          cf_order_id?: string | null
          cf_payment_session_id?: string | null
          city?: string | null
          class_level?: string
          created_at?: string
          date_of_birth?: string | null
          email?: string
          exam_mode?: string | null
          exam_slot?: string | null
          full_name?: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          payment_ref?: string | null
          payment_status?: string
          phone?: string
          preferred_centre_id?: string | null
          preferred_centre_label?: string | null
          school_name?: string | null
          state?: string | null
          status?: string
          target_exam?: string
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "boost_registrations_preferred_centre_id_fkey"
            columns: ["preferred_centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      boost_settings: {
        Row: {
          apply_deadline_days_before: number
          apply_deadline_time: string
          created_at: string
          exam_dates: string[]
          id: string
          price_inr: number
          updated_at: string
        }
        Insert: {
          apply_deadline_days_before?: number
          apply_deadline_time?: string
          created_at?: string
          exam_dates?: string[]
          id: string
          price_inr?: number
          updated_at?: string
        }
        Update: {
          apply_deadline_days_before?: number
          apply_deadline_time?: string
          created_at?: string
          exam_dates?: string[]
          id?: string
          price_inr?: number
          updated_at?: string
        }
        Relationships: []
      }
      boost_syllabus_resources: {
        Row: {
          class_label: string
          created_at: string
          id: string
          sample_paper_path: string | null
          sort_order: number
          syllabus_path: string | null
          updated_at: string
        }
        Insert: {
          class_label: string
          created_at?: string
          id?: string
          sample_paper_path?: string | null
          sort_order?: number
          syllabus_path?: string | null
          updated_at?: string
        }
        Update: {
          class_label?: string
          created_at?: string
          id?: string
          sample_paper_path?: string | null
          sort_order?: number
          syllabus_path?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      centre_banners: {
        Row: {
          centre_id: string
          created_at: string
          cta_label: string | null
          cta_url: string | null
          id: string
          image_url: string
          is_active: boolean
          sort_order: number
          subtitle: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          centre_id: string
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          id?: string
          image_url: string
          is_active?: boolean
          sort_order?: number
          subtitle?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          centre_id?: string
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          id?: string
          image_url?: string
          is_active?: boolean
          sort_order?: number
          subtitle?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "center_banners_center_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      centre_carousel_banners: {
        Row: {
          centre_id: string
          created_at: string
          id: string
          image_url: string
          is_active: boolean
          link: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          centre_id: string
          created_at?: string
          id?: string
          image_url: string
          is_active?: boolean
          link?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          centre_id?: string
          created_at?: string
          id?: string
          image_url?: string
          is_active?: boolean
          link?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "centre_carousel_banners_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      centre_gallery: {
        Row: {
          caption: string | null
          centre_id: string
          created_at: string
          created_by: string | null
          id: string
          image_url: string
          is_published: boolean
          kind: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          caption?: string | null
          centre_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          image_url: string
          is_published?: boolean
          kind?: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          caption?: string | null
          centre_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          image_url?: string
          is_published?: boolean
          kind?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "center_gallery_center_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      centre_notification_targets: {
        Row: {
          centre_id: string
          id: string
          notification_id: string
        }
        Insert: {
          centre_id: string
          id?: string
          notification_id: string
        }
        Update: {
          centre_id?: string
          id?: string
          notification_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "centre_notification_targets_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "centre_notification_targets_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "centre_notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      centre_notifications: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          priority: string
          title: string
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          priority?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          priority?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      centre_staff: {
        Row: {
          centre_id: string
          created_at: string
          id: string
          role: string
          updated_at: string
          user_id: string
        }
        Insert: {
          centre_id: string
          created_at?: string
          id?: string
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          centre_id?: string
          created_at?: string
          id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "center_staff_center_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      centre_updates: {
        Row: {
          body: string
          centre_id: string
          created_at: string
          created_by: string | null
          id: string
          image_url: string | null
          is_published: boolean
          posted_at: string
          title: string
          updated_at: string
        }
        Insert: {
          body: string
          centre_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          image_url?: string | null
          is_published?: boolean
          posted_at?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          centre_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          image_url?: string | null
          is_published?: boolean
          posted_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "center_updates_center_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      centres: {
        Row: {
          address: string
          area: string | null
          centre_code: string | null
          city: string
          city_code: string | null
          created_at: string
          created_by: string | null
          email: string | null
          established: number | null
          facilities: string[]
          featured_rank: number | null
          id: string
          image_url: string | null
          is_featured: boolean
          is_hq: boolean
          is_pinned: boolean
          is_published: boolean
          is_suspended: boolean
          phone: string
          region: string
          roll_prefix: string | null
          roll_seq: number
          selections_count: string | null
          selections_note: string | null
          selections_year: number | null
          slug: string
          sort_order: number
          state: string
          students_mentored: string | null
          students_mentored_note: string | null
          suspended_at: string | null
          suspension_reason: string | null
          theme: string
          updated_at: string
          verified: boolean
        }
        Insert: {
          address?: string
          area?: string | null
          centre_code?: string | null
          city: string
          city_code?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          established?: number | null
          facilities?: string[]
          featured_rank?: number | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_hq?: boolean
          is_pinned?: boolean
          is_published?: boolean
          is_suspended?: boolean
          phone?: string
          region?: string
          roll_prefix?: string | null
          roll_seq?: number
          selections_count?: string | null
          selections_note?: string | null
          selections_year?: number | null
          slug: string
          sort_order?: number
          state: string
          students_mentored?: string | null
          students_mentored_note?: string | null
          suspended_at?: string | null
          suspension_reason?: string | null
          theme?: string
          updated_at?: string
          verified?: boolean
        }
        Update: {
          address?: string
          area?: string | null
          centre_code?: string | null
          city?: string
          city_code?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          established?: number | null
          facilities?: string[]
          featured_rank?: number | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_hq?: boolean
          is_pinned?: boolean
          is_published?: boolean
          is_suspended?: boolean
          phone?: string
          region?: string
          roll_prefix?: string | null
          roll_seq?: number
          selections_count?: string | null
          selections_note?: string | null
          selections_year?: number | null
          slug?: string
          sort_order?: number
          state?: string
          students_mentored?: string | null
          students_mentored_note?: string | null
          suspended_at?: string | null
          suspension_reason?: string | null
          theme?: string
          updated_at?: string
          verified?: boolean
        }
        Relationships: []
      }
      chapter_quiz_attempts: {
        Row: {
          answers: Json
          created_at: string
          id: string
          quiz_id: string
          score: number
          total: number
          user_id: string
        }
        Insert: {
          answers?: Json
          created_at?: string
          id?: string
          quiz_id: string
          score?: number
          total?: number
          user_id: string
        }
        Update: {
          answers?: Json
          created_at?: string
          id?: string
          quiz_id?: string
          score?: number
          total?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chapter_quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "chapter_quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      chapter_quiz_questions: {
        Row: {
          correct_index: number
          created_at: string
          explanation: string | null
          id: string
          options: Json
          position: number
          question: string
          quiz_id: string
        }
        Insert: {
          correct_index: number
          created_at?: string
          explanation?: string | null
          id?: string
          options: Json
          position?: number
          question: string
          quiz_id: string
        }
        Update: {
          correct_index?: number
          created_at?: string
          explanation?: string | null
          id?: string
          options?: Json
          position?: number
          question?: string
          quiz_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chapter_quiz_questions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "chapter_quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      chapter_quizzes: {
        Row: {
          chapter_id: string
          course_id: string
          created_at: string
          description: string | null
          id: string
          is_published: boolean
          position: number
          title: string
          updated_at: string
        }
        Insert: {
          chapter_id: string
          course_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_published?: boolean
          position?: number
          title: string
          updated_at?: string
        }
        Update: {
          chapter_id?: string
          course_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_published?: boolean
          position?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      chapters: {
        Row: {
          course_id: string
          created_at: string
          id: string
          is_published: boolean
          position: number
          subject: string | null
          title: string
          updated_at: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          is_published?: boolean
          position?: number
          subject?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          is_published?: boolean
          position?: number
          subject?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chapters_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_channels: {
        Row: {
          created_at: string
          display_order: number
          href: string
          id: string
          is_active: boolean
          kind: string
          label: string
          updated_at: string
          value: string
        }
        Insert: {
          created_at?: string
          display_order?: number
          href: string
          id?: string
          is_active?: boolean
          kind?: string
          label: string
          updated_at?: string
          value: string
        }
        Update: {
          created_at?: string
          display_order?: number
          href?: string
          id?: string
          is_active?: boolean
          kind?: string
          label?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      course_batches: {
        Row: {
          centre_id: string | null
          class_level: string | null
          code: string
          course_id: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          stream: string | null
          updated_at: string
          visibility: Database["public"]["Enums"]["batch_visibility"]
        }
        Insert: {
          centre_id?: string | null
          class_level?: string | null
          code: string
          course_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          stream?: string | null
          updated_at?: string
          visibility: Database["public"]["Enums"]["batch_visibility"]
        }
        Update: {
          centre_id?: string | null
          class_level?: string | null
          code?: string
          course_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          stream?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["batch_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "course_batches_center_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_batches_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_enquiries: {
        Row: {
          admin_notes: string | null
          city: string | null
          class_level: string | null
          course_id: string | null
          course_name: string
          course_price: number | null
          created_at: string
          email: string
          full_name: string
          id: string
          message: string | null
          paid_at: string | null
          parent_phone: string | null
          payment_id: string | null
          payment_order_id: string | null
          payment_status: string
          phone: string
          preferred_centre_id: string | null
          state: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          admin_notes?: string | null
          city?: string | null
          class_level?: string | null
          course_id?: string | null
          course_name: string
          course_price?: number | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          message?: string | null
          paid_at?: string | null
          parent_phone?: string | null
          payment_id?: string | null
          payment_order_id?: string | null
          payment_status?: string
          phone: string
          preferred_centre_id?: string | null
          state?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          city?: string | null
          class_level?: string | null
          course_id?: string | null
          course_name?: string
          course_price?: number | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          message?: string | null
          paid_at?: string | null
          parent_phone?: string | null
          payment_id?: string | null
          payment_order_id?: string | null
          payment_status?: string
          phone?: string
          preferred_centre_id?: string | null
          state?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "course_enquiries_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_enquiries_preferred_centre_id_fkey"
            columns: ["preferred_centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      course_offerings: {
        Row: {
          centre_id: string
          course_id: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          original_price: number | null
          price: number
          updated_at: string
        }
        Insert: {
          centre_id: string
          course_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          original_price?: number | null
          price: number
          updated_at?: string
        }
        Update: {
          centre_id?: string
          course_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          original_price?: number | null
          price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_offerings_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_offerings_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_pdfs: {
        Row: {
          course_id: string
          created_at: string
          file_url: string
          id: string
          position: number
          size_bytes: number | null
          title: string
          updated_at: string
        }
        Insert: {
          course_id: string
          created_at?: string
          file_url: string
          id?: string
          position?: number
          size_bytes?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          file_url?: string
          id?: string
          position?: number
          size_bytes?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      course_resources: {
        Row: {
          chapter_id: string | null
          course_id: string
          created_at: string
          description: string | null
          file_size_bytes: number | null
          file_url: string
          id: string
          is_published: boolean
          mime_type: string | null
          position: number
          resource_type: string
          subtopic_id: string | null
          title: string
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          chapter_id?: string | null
          course_id: string
          created_at?: string
          description?: string | null
          file_size_bytes?: number | null
          file_url: string
          id?: string
          is_published?: boolean
          mime_type?: string | null
          position?: number
          resource_type?: string
          subtopic_id?: string | null
          title: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          chapter_id?: string | null
          course_id?: string
          created_at?: string
          description?: string | null
          file_size_bytes?: number | null
          file_url?: string
          id?: string
          is_published?: boolean
          mime_type?: string | null
          position?: number
          resource_type?: string
          subtopic_id?: string | null
          title?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "course_resources_subtopic_id_fkey"
            columns: ["subtopic_id"]
            isOneToOne: false
            referencedRelation: "course_subtopics"
            referencedColumns: ["id"]
          },
        ]
      }
      course_reviews: {
        Row: {
          course_id: string
          created_at: string
          id: string
          rating: number
          review: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          rating: number
          review?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          rating?: number
          review?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_reviews_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_subjects: {
        Row: {
          color: string | null
          course_id: string
          created_at: string
          icon: string | null
          id: string
          name: string
          position: number
          updated_at: string
        }
        Insert: {
          color?: string | null
          course_id: string
          created_at?: string
          icon?: string | null
          id?: string
          name: string
          position?: number
          updated_at?: string
        }
        Update: {
          color?: string | null
          course_id?: string
          created_at?: string
          icon?: string | null
          id?: string
          name?: string
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_subjects_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_subtopics: {
        Row: {
          course_id: string
          created_at: string
          description: string | null
          id: string
          name: string
          position: number
          topic_id: string
          updated_at: string
        }
        Insert: {
          course_id: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          position?: number
          topic_id: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          position?: number
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_subtopics_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_subtopics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "course_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      course_topics: {
        Row: {
          course_id: string
          created_at: string
          id: string
          name: string
          position: number
          subject_id: string
          updated_at: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          name: string
          position?: number
          subject_id: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
          subject_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_topics_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_topics_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "course_subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          badge: string | null
          centre_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          description_html: string | null
          discount_percent: number | null
          duration_hours: number | null
          duration_label: string | null
          education_level: string | null
          educator_name: string
          end_date: string | null
          id: string
          included_services: string[] | null
          is_featured: boolean | null
          is_global: boolean
          is_private: boolean
          is_published: boolean | null
          language: string | null
          level: string | null
          mode: string | null
          name: string
          original_price: number | null
          price: number
          rating: number | null
          requirements: string[]
          short_description: string | null
          slug: string
          sort_order: number
          subject: string
          subjects_covered: string[] | null
          tags: string[] | null
          target_exam: string | null
          thumbnail_url: string | null
          total_enrolled: number | null
          total_lessons: number | null
          updated_at: string
          what_youll_learn: string[]
        }
        Insert: {
          badge?: string | null
          centre_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          description_html?: string | null
          discount_percent?: number | null
          duration_hours?: number | null
          duration_label?: string | null
          education_level?: string | null
          educator_name: string
          end_date?: string | null
          id?: string
          included_services?: string[] | null
          is_featured?: boolean | null
          is_global?: boolean
          is_private?: boolean
          is_published?: boolean | null
          language?: string | null
          level?: string | null
          mode?: string | null
          name: string
          original_price?: number | null
          price?: number
          rating?: number | null
          requirements?: string[]
          short_description?: string | null
          slug: string
          sort_order?: number
          subject: string
          subjects_covered?: string[] | null
          tags?: string[] | null
          target_exam?: string | null
          thumbnail_url?: string | null
          total_enrolled?: number | null
          total_lessons?: number | null
          updated_at?: string
          what_youll_learn?: string[]
        }
        Update: {
          badge?: string | null
          centre_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          description_html?: string | null
          discount_percent?: number | null
          duration_hours?: number | null
          duration_label?: string | null
          education_level?: string | null
          educator_name?: string
          end_date?: string | null
          id?: string
          included_services?: string[] | null
          is_featured?: boolean | null
          is_global?: boolean
          is_private?: boolean
          is_published?: boolean | null
          language?: string | null
          level?: string | null
          mode?: string | null
          name?: string
          original_price?: number | null
          price?: number
          rating?: number | null
          requirements?: string[]
          short_description?: string | null
          slug?: string
          sort_order?: number
          subject?: string
          subjects_covered?: string[] | null
          tags?: string[] | null
          target_exam?: string | null
          thumbnail_url?: string | null
          total_enrolled?: number | null
          total_lessons?: number | null
          updated_at?: string
          what_youll_learn?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "courses_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      educator_follows: {
        Row: {
          created_at: string
          educator_name: string
          educator_subject: string | null
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          educator_name: string
          educator_subject?: string | null
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          educator_name?: string
          educator_subject?: string | null
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      enquiries: {
        Row: {
          assigned_to: string | null
          category: string | null
          centre_id: string | null
          city: string | null
          class_level: string | null
          created_at: string
          email: string | null
          id: string
          message: string
          name: string
          phone: string | null
          priority: string
          region: string | null
          source: string
          source_type: string
          staff_notes: string | null
          state: string | null
          status: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          category?: string | null
          centre_id?: string | null
          city?: string | null
          class_level?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message: string
          name: string
          phone?: string | null
          priority?: string
          region?: string | null
          source?: string
          source_type?: string
          staff_notes?: string | null
          state?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          category?: string | null
          centre_id?: string | null
          city?: string | null
          class_level?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message?: string
          name?: string
          phone?: string | null
          priority?: string
          region?: string | null
          source?: string
          source_type?: string
          staff_notes?: string | null
          state?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enquiries_center_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollments: {
        Row: {
          centre_id: string | null
          completed_lessons: number
          course_id: string
          created_at: string
          expires_at: string | null
          id: string
          is_active: boolean
          last_accessed_at: string | null
          last_lesson_title: string | null
          offering_id: string | null
          progress_percent: number
          updated_at: string
          user_id: string
        }
        Insert: {
          centre_id?: string | null
          completed_lessons?: number
          course_id: string
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          last_accessed_at?: string | null
          last_lesson_title?: string | null
          offering_id?: string | null
          progress_percent?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          centre_id?: string | null
          completed_lessons?: number
          course_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          last_accessed_at?: string | null
          last_lesson_title?: string | null
          offering_id?: string | null
          progress_percent?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
        ]
      }
      exams: {
        Row: {
          code: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      gallery_album_images: {
        Row: {
          album_id: string
          created_at: string
          id: string
          image_url: string
          sort_order: number
        }
        Insert: {
          album_id: string
          created_at?: string
          id?: string
          image_url: string
          sort_order?: number
        }
        Update: {
          album_id?: string
          created_at?: string
          id?: string
          image_url?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "gallery_album_images_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "gallery_albums"
            referencedColumns: ["id"]
          },
        ]
      }
      gallery_albums: {
        Row: {
          cover_url: string | null
          created_at: string
          id: string
          is_active: boolean
          kind: string
          sort_order: number
          title: string
          updated_at: string
          video_url: string | null
        }
        Insert: {
          cover_url?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          kind: string
          sort_order?: number
          title: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          cover_url?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          sort_order?: number
          title?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: []
      }
      landing_advantages: {
        Row: {
          alt_text: string | null
          created_at: string
          id: string
          image_url: string
          is_active: boolean
          link_url: string
          sort_order: number
          title: string | null
          updated_at: string
        }
        Insert: {
          alt_text?: string | null
          created_at?: string
          id?: string
          image_url: string
          is_active?: boolean
          link_url?: string
          sort_order?: number
          title?: string | null
          updated_at?: string
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          id?: string
          image_url?: string
          is_active?: boolean
          link_url?: string
          sort_order?: number
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      landing_hero_banners: {
        Row: {
          alt: string | null
          created_at: string
          id: string
          image_url: string
          is_active: boolean
          link: string | null
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          alt?: string | null
          created_at?: string
          id?: string
          image_url: string
          is_active?: boolean
          link?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          alt?: string | null
          created_at?: string
          id?: string
          image_url?: string
          is_active?: boolean
          link?: string | null
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      landing_page_config: {
        Row: {
          about: Json
          banners: Json
          contact: Json
          cta: Json
          details: Json
          faqs: Json
          featured: Json
          form_config: Json
          hero: Json
          highlights: Json
          id: string
          is_published: boolean
          outcomes: Json
          overview: string | null
          top_banner: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          about?: Json
          banners?: Json
          contact?: Json
          cta?: Json
          details?: Json
          faqs?: Json
          featured?: Json
          form_config?: Json
          hero?: Json
          highlights?: Json
          id?: string
          is_published?: boolean
          outcomes?: Json
          overview?: string | null
          top_banner?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          about?: Json
          banners?: Json
          contact?: Json
          cta?: Json
          details?: Json
          faqs?: Json
          featured?: Json
          form_config?: Json
          hero?: Json
          highlights?: Json
          id?: string
          is_published?: boolean
          outcomes?: Json
          overview?: string | null
          top_banner?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      landing_page_leads: {
        Row: {
          city: string | null
          class_level: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          message: string | null
          notes: string | null
          phone: string
          source: string
          status: string
          updated_at: string
          user_agent: string | null
          utm_campaign: string | null
          utm_medium: string | null
          utm_source: string | null
        }
        Insert: {
          city?: string | null
          class_level?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          message?: string | null
          notes?: string | null
          phone: string
          source?: string
          status?: string
          updated_at?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Update: {
          city?: string | null
          class_level?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          message?: string | null
          notes?: string | null
          phone?: string
          source?: string
          status?: string
          updated_at?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Relationships: []
      }
      leadership_profiles: {
        Row: {
          created_at: string
          headline: string | null
          hero_photo_url: string | null
          honorific: string | null
          id: string
          intro: string | null
          is_active: boolean
          name: string
          pull_quote: string | null
          recognition_text: string | null
          slug: string
          sort_order: number
          tags: string[] | null
          title: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          headline?: string | null
          hero_photo_url?: string | null
          honorific?: string | null
          id?: string
          intro?: string | null
          is_active?: boolean
          name: string
          pull_quote?: string | null
          recognition_text?: string | null
          slug: string
          sort_order?: number
          tags?: string[] | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          headline?: string | null
          hero_photo_url?: string | null
          honorific?: string | null
          id?: string
          intro?: string | null
          is_active?: boolean
          name?: string
          pull_quote?: string | null
          recognition_text?: string | null
          slug?: string
          sort_order?: number
          tags?: string[] | null
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      leadership_sections: {
        Row: {
          body: string
          created_at: string
          heading: string
          id: string
          leadership_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          heading: string
          id?: string
          leadership_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          heading?: string
          id?: string
          leadership_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leadership_sections_leadership_id_fkey"
            columns: ["leadership_id"]
            isOneToOne: false
            referencedRelation: "leadership_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lecture_bucket: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          duration_seconds: number | null
          id: string
          subject: string
          tags: string[]
          thumbnail_url: string | null
          title: string
          topic: string | null
          updated_at: string
          youtube_url: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_seconds?: number | null
          id?: string
          subject: string
          tags?: string[]
          thumbnail_url?: string | null
          title: string
          topic?: string | null
          updated_at?: string
          youtube_url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_seconds?: number | null
          id?: string
          subject?: string
          tags?: string[]
          thumbnail_url?: string | null
          title?: string
          topic?: string | null
          updated_at?: string
          youtube_url?: string
        }
        Relationships: []
      }
      lesson_notes: {
        Row: {
          content: string
          created_at: string
          id: string
          lesson_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content?: string
          created_at?: string
          id?: string
          lesson_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          lesson_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_notes_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_progress: {
        Row: {
          course_id: string
          created_at: string
          id: string
          is_completed: boolean
          last_watched_at: string
          lesson_slug: string
          lesson_title: string | null
          total_seconds: number
          updated_at: string
          user_id: string
          watched_seconds: number
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          is_completed?: boolean
          last_watched_at?: string
          lesson_slug: string
          lesson_title?: string | null
          total_seconds?: number
          updated_at?: string
          user_id: string
          watched_seconds?: number
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          is_completed?: boolean
          last_watched_at?: string
          lesson_slug?: string
          lesson_title?: string | null
          total_seconds?: number
          updated_at?: string
          user_id?: string
          watched_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "lesson_progress_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          chapter_id: string
          course_id: string
          created_at: string
          duration_seconds: number
          id: string
          is_free_preview: boolean
          is_published: boolean
          lecture_id: string | null
          position: number
          slug: string
          title: string
          type: string
          updated_at: string
          video_url: string | null
        }
        Insert: {
          chapter_id: string
          course_id: string
          created_at?: string
          duration_seconds?: number
          id?: string
          is_free_preview?: boolean
          is_published?: boolean
          lecture_id?: string | null
          position?: number
          slug: string
          title: string
          type?: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          chapter_id?: string
          course_id?: string
          created_at?: string
          duration_seconds?: number
          id?: string
          is_free_preview?: boolean
          is_published?: boolean
          lecture_id?: string | null
          position?: number
          slug?: string
          title?: string
          type?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lessons_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lecture_bucket"
            referencedColumns: ["id"]
          },
        ]
      }
      live_class_attendance: {
        Row: {
          class_id: string
          created_at: string
          id: string
          joined_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          joined_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          joined_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_class_attendance_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "live_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      live_class_messages: {
        Row: {
          class_id: string
          created_at: string
          display_name: string
          id: string
          is_teacher: boolean
          message: string
          user_id: string
        }
        Insert: {
          class_id: string
          created_at?: string
          display_name: string
          id?: string
          is_teacher?: boolean
          message: string
          user_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          display_name?: string
          id?: string
          is_teacher?: boolean
          message?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_class_messages_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "live_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      live_class_templates: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          duration_minutes: number
          educator_avatar: string | null
          educator_name: string | null
          id: string
          max_participants: number | null
          meeting_url: string | null
          name: string
          subject: string
          target_exam: string | null
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          duration_minutes?: number
          educator_avatar?: string | null
          educator_name?: string | null
          id?: string
          max_participants?: number | null
          meeting_url?: string | null
          name: string
          subject: string
          target_exam?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          duration_minutes?: number
          educator_avatar?: string | null
          educator_name?: string | null
          id?: string
          max_participants?: number | null
          meeting_url?: string | null
          name?: string
          subject?: string
          target_exam?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      live_classes: {
        Row: {
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          centre_id: string | null
          centre_online_course_id: string | null
          course_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          educator_avatar: string | null
          educator_name: string
          ends_at: string | null
          id: string
          max_participants: number | null
          meeting_url: string | null
          recording_url: string | null
          scheduled_by: string | null
          slug: string
          starts_at: string
          status: string
          subject: string
          target_exam: string | null
          title: string
          updated_at: string
        }
        Insert: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          centre_id?: string | null
          centre_online_course_id?: string | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          educator_avatar?: string | null
          educator_name: string
          ends_at?: string | null
          id?: string
          max_participants?: number | null
          meeting_url?: string | null
          recording_url?: string | null
          scheduled_by?: string | null
          slug?: string
          starts_at: string
          status?: string
          subject: string
          target_exam?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          centre_id?: string | null
          centre_online_course_id?: string | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          educator_avatar?: string | null
          educator_name?: string
          ends_at?: string | null
          id?: string
          max_participants?: number | null
          meeting_url?: string | null
          recording_url?: string | null
          scheduled_by?: string | null
          slug?: string
          starts_at?: string
          status?: string
          subject?: string
          target_exam?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_classes_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_classes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      module_pack_items: {
        Row: {
          book_id: string
          created_at: string
          id: string
          pack_id: string
          position: number
        }
        Insert: {
          book_id: string
          created_at?: string
          id?: string
          pack_id: string
          position?: number
        }
        Update: {
          book_id?: string
          created_at?: string
          id?: string
          pack_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "module_pack_items_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "module_pack_items_pack_id_fkey"
            columns: ["pack_id"]
            isOneToOne: false
            referencedRelation: "module_packs"
            referencedColumns: ["id"]
          },
        ]
      }
      module_packs: {
        Row: {
          class_level: string | null
          cover_url: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_published: boolean
          original_price: number | null
          price: number
          slug: string
          sort_order: number
          target_exam: string | null
          title: string
          updated_at: string
        }
        Insert: {
          class_level?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          original_price?: number | null
          price?: number
          slug: string
          sort_order?: number
          target_exam?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          class_level?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          original_price?: number | null
          price?: number
          slug?: string
          sort_order?: number
          target_exam?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          created_at: string
          email_doubt_answered: boolean
          email_live_class_reminder: boolean
          email_mentor_message: boolean
          email_payment_receipt: boolean
          email_system: boolean
          id: string
          inapp_doubt_answered: boolean
          inapp_live_class_reminder: boolean
          inapp_mentor_message: boolean
          inapp_payment_receipt: boolean
          inapp_system: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email_doubt_answered?: boolean
          email_live_class_reminder?: boolean
          email_mentor_message?: boolean
          email_payment_receipt?: boolean
          email_system?: boolean
          id?: string
          inapp_doubt_answered?: boolean
          inapp_live_class_reminder?: boolean
          inapp_mentor_message?: boolean
          inapp_payment_receipt?: boolean
          inapp_system?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email_doubt_answered?: boolean
          email_live_class_reminder?: boolean
          email_mentor_message?: boolean
          email_payment_receipt?: boolean
          email_system?: boolean
          id?: string
          inapp_doubt_answered?: boolean
          inapp_live_class_reminder?: boolean
          inapp_mentor_message?: boolean
          inapp_payment_receipt?: boolean
          inapp_system?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          archived_at: string | null
          body: string | null
          created_at: string
          id: string
          link: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read_at?: string | null
          title: string
          type?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          item_id: string
          item_title: string
          item_type: string
          order_id: string
          quantity: number
          unit_price: number
        }
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          item_title: string
          item_type: string
          order_id: string
          quantity?: number
          unit_price: number
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          item_title?: string
          item_type?: string
          order_id?: string
          quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          cf_order_id: string | null
          cf_payment_session_id: string | null
          created_at: string
          currency: string
          id: string
          notes: string | null
          provider: string | null
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          razorpay_signature: string | null
          resolved_centre_id: string | null
          resolved_offering_id: string | null
          shipping_address: string | null
          shipping_city: string | null
          shipping_fee: number
          shipping_name: string | null
          shipping_phone: string | null
          shipping_pincode: string | null
          shipping_state: string | null
          status: string
          subtotal: number
          total: number
          updated_at: string
          user_id: string
        }
        Insert: {
          cf_order_id?: string | null
          cf_payment_session_id?: string | null
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          provider?: string | null
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          razorpay_signature?: string | null
          resolved_centre_id?: string | null
          resolved_offering_id?: string | null
          shipping_address?: string | null
          shipping_city?: string | null
          shipping_fee?: number
          shipping_name?: string | null
          shipping_phone?: string | null
          shipping_pincode?: string | null
          shipping_state?: string | null
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          cf_order_id?: string | null
          cf_payment_session_id?: string | null
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          provider?: string | null
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          razorpay_signature?: string | null
          resolved_centre_id?: string | null
          resolved_offering_id?: string | null
          shipping_address?: string | null
          shipping_city?: string | null
          shipping_fee?: number
          shipping_name?: string | null
          shipping_phone?: string | null
          shipping_pincode?: string | null
          shipping_state?: string | null
          status?: string
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_resolved_centre_id_fkey"
            columns: ["resolved_centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_resolved_offering_id_fkey"
            columns: ["resolved_offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          external_id: string | null
          gateway: string
          id: string
          metadata: Json | null
          order_ref: string | null
          plan: string | null
          refunded_at: string | null
          status: string
          student_name: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: string
          external_id?: string | null
          gateway?: string
          id?: string
          metadata?: Json | null
          order_ref?: string | null
          plan?: string | null
          refunded_at?: string | null
          status?: string
          student_name?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          external_id?: string | null
          gateway?: string
          id?: string
          metadata?: Json | null
          order_ref?: string | null
          plan?: string | null
          refunded_at?: string | null
          status?: string
          student_name?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      phone_otps: {
        Row: {
          attempts: number
          created_at: string
          expires_at: string
          id: string
          ip: string | null
          otp_hash: string
          phone: string
          purpose: string
          user_id: string | null
          verified_at: string | null
        }
        Insert: {
          attempts?: number
          created_at?: string
          expires_at: string
          id?: string
          ip?: string | null
          otp_hash: string
          phone: string
          purpose: string
          user_id?: string | null
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          expires_at?: string
          id?: string
          ip?: string | null
          otp_hash?: string
          phone?: string
          purpose?: string
          user_id?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
      phone_verifications: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          phone: string
          purpose: string | null
          user_id: string
          verified_at: string
        }
        Insert: {
          created_at?: string
          expires_at?: string | null
          id?: string
          phone: string
          purpose?: string | null
          user_id: string
          verified_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          phone?: string
          purpose?: string | null
          user_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          admin_email_alerts: boolean
          id: number
          maintenance_mode: boolean
          open_registrations: boolean
          site_name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          admin_email_alerts?: boolean
          id?: number
          maintenance_mode?: boolean
          open_registrations?: boolean
          site_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          admin_email_alerts?: boolean
          id?: number
          maintenance_mode?: boolean
          open_registrations?: boolean
          site_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          avatar_url: string | null
          batch_id: string | null
          batch_label: string | null
          cbt_password_set_at: string | null
          centre_id: string | null
          city: string | null
          class_level: string | null
          country: string | null
          created_at: string
          dob: string | null
          father_name: string | null
          full_name: string | null
          goal: string | null
          id: string
          is_associated_to_school: boolean
          is_bansal_offline_student: boolean
          is_suspended: boolean
          onboarding_completed: boolean
          parent_phone: string | null
          parent_phone_e164: string | null
          phone: string | null
          phone_e164: string | null
          phone_verified: boolean
          plan: string
          roll_number: string | null
          school_id: string | null
          state: string | null
          student_status: Database["public"]["Enums"]["student_status"]
          target_exam: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_status?: string
          avatar_url?: string | null
          batch_id?: string | null
          batch_label?: string | null
          cbt_password_set_at?: string | null
          centre_id?: string | null
          city?: string | null
          class_level?: string | null
          country?: string | null
          created_at?: string
          dob?: string | null
          father_name?: string | null
          full_name?: string | null
          goal?: string | null
          id?: string
          is_associated_to_school?: boolean
          is_bansal_offline_student?: boolean
          is_suspended?: boolean
          onboarding_completed?: boolean
          parent_phone?: string | null
          parent_phone_e164?: string | null
          phone?: string | null
          phone_e164?: string | null
          phone_verified?: boolean
          plan?: string
          roll_number?: string | null
          school_id?: string | null
          state?: string | null
          student_status?: Database["public"]["Enums"]["student_status"]
          target_exam?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_status?: string
          avatar_url?: string | null
          batch_id?: string | null
          batch_label?: string | null
          cbt_password_set_at?: string | null
          centre_id?: string | null
          city?: string | null
          class_level?: string | null
          country?: string | null
          created_at?: string
          dob?: string | null
          father_name?: string | null
          full_name?: string | null
          goal?: string | null
          id?: string
          is_associated_to_school?: boolean
          is_bansal_offline_student?: boolean
          is_suspended?: boolean
          onboarding_completed?: boolean
          parent_phone?: string | null
          parent_phone_e164?: string | null
          phone?: string | null
          phone_e164?: string | null
          phone_verified?: boolean
          plan?: string
          roll_number?: string | null
          school_id?: string | null
          state?: string | null
          student_status?: Database["public"]["Enums"]["student_status"]
          target_exam?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "course_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_center_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      question_bank: {
        Row: {
          answer_range_max: number | null
          answer_range_min: number | null
          centre_id: string | null
          class_level: string | null
          correct_answer: Json
          created_at: string
          created_by: string | null
          difficulty: string
          explanation: string | null
          id: string
          import_batch_id: string | null
          is_public: boolean
          marks_correct: number
          marks_wrong: number
          match_left: Json | null
          numerical_answer: number | null
          option_images: Json
          options: Json
          partial_marking: boolean
          question_image_url: string | null
          question_text: string
          question_type: string
          solution_image_url: string | null
          source_filename: string | null
          stream: string | null
          subtopic: string | null
          content_hash: string | null
          stem_hash: string | null
          subject: string
          tags: string[]
          test_type: string | null
          tolerance: number
          topic: string | null
          updated_at: string
        }
        Insert: {
          answer_range_max?: number | null
          answer_range_min?: number | null
          centre_id?: string | null
          class_level?: string | null
          correct_answer: Json
          created_at?: string
          created_by?: string | null
          difficulty?: string
          explanation?: string | null
          id?: string
          import_batch_id?: string | null
          is_public?: boolean
          marks_correct?: number
          marks_wrong?: number
          match_left?: Json | null
          numerical_answer?: number | null
          option_images?: Json
          options?: Json
          partial_marking?: boolean
          question_image_url?: string | null
          question_text: string
          question_type?: string
          solution_image_url?: string | null
          source_filename?: string | null
          stream?: string | null
          subtopic?: string | null
          content_hash?: string | null
          stem_hash?: string | null
          subject: string
          tags?: string[]
          test_type?: string | null
          tolerance?: number
          topic?: string | null
          updated_at?: string
        }
        Update: {
          answer_range_max?: number | null
          answer_range_min?: number | null
          centre_id?: string | null
          class_level?: string | null
          correct_answer?: Json
          created_at?: string
          created_by?: string | null
          difficulty?: string
          explanation?: string | null
          id?: string
          import_batch_id?: string | null
          is_public?: boolean
          marks_correct?: number
          marks_wrong?: number
          match_left?: Json | null
          numerical_answer?: number | null
          option_images?: Json
          options?: Json
          partial_marking?: boolean
          question_image_url?: string | null
          question_text?: string
          question_type?: string
          solution_image_url?: string | null
          source_filename?: string | null
          stream?: string | null
          subtopic?: string | null
          content_hash?: string | null
          stem_hash?: string | null
          subject?: string
          tags?: string[]
          test_type?: string | null
          tolerance?: number
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_bank_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      question_import_batches: {
        Row: {
          created_at: string
          error_log: Json
          filename: string
          id: string
          image_count: number
          question_count: number
          status: string
          target_id: string | null
          target_type: string
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          error_log?: Json
          filename: string
          id?: string
          image_count?: number
          question_count?: number
          status?: string
          target_id?: string | null
          target_type: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          error_log?: Json
          filename?: string
          id?: string
          image_count?: number
          question_count?: number
          status?: string
          target_id?: string | null
          target_type?: string
          uploaded_by?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          category: string
          created_at: string
          description: string
          evidence_url: string | null
          handled_by: string | null
          id: string
          reported_name: string
          reported_role: string
          reported_user_id: string | null
          reporter_id: string
          resolution_notes: string | null
          status: string
          subject: string
          updated_at: string
        }
        Insert: {
          category?: string
          created_at?: string
          description: string
          evidence_url?: string | null
          handled_by?: string | null
          id?: string
          reported_name: string
          reported_role?: string
          reported_user_id?: string | null
          reporter_id: string
          resolution_notes?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          evidence_url?: string | null
          handled_by?: string | null
          id?: string
          reported_name?: string
          reported_role?: string
          reported_user_id?: string | null
          reporter_id?: string
          resolution_notes?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      role_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          id: string
          role_id: string
          user_id: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          role_id: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          role_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_assignments_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          can_create: boolean
          can_delete: boolean
          can_edit: boolean
          can_export: boolean
          can_view: boolean
          created_at: string
          id: string
          module: string
          role_id: string
          updated_at: string
        }
        Insert: {
          can_create?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_export?: boolean
          can_view?: boolean
          created_at?: string
          id?: string
          module: string
          role_id: string
          updated_at?: string
        }
        Update: {
          can_create?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_export?: boolean
          can_view?: boolean
          created_at?: string
          id?: string
          module?: string
          role_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          scope: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          scope: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          scope?: string
          updated_at?: string
        }
        Relationships: []
      }
      schools: {
        Row: {
          address: string | null
          board: string | null
          city: string | null
          code: string | null
          contact_email: string | null
          contact_person: string | null
          contact_phone: string | null
          country: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          board?: string | null
          city?: string | null
          code?: string | null
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          board?: string | null
          city?: string | null
          code?: string | null
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      site_banners: {
        Row: {
          created_at: string
          cta_label: string | null
          cta_link: string | null
          headline: string | null
          id: string
          image_url: string | null
          is_active: boolean
          page_key: string
          subheading: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          cta_label?: string | null
          cta_link?: string | null
          headline?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          page_key: string
          subheading?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          cta_label?: string | null
          cta_link?: string | null
          headline?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          page_key?: string
          subheading?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      site_pages: {
        Row: {
          content_html: string
          slug: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          content_html?: string
          slug: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          content_html?: string
          slug?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      site_stats: {
        Row: {
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          key: string
          label: string
          sort_order: number
          suffix: string | null
          updated_at: string
          value: string
        }
        Insert: {
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          key: string
          label: string
          sort_order?: number
          suffix?: string | null
          updated_at?: string
          value: string
        }
        Update: {
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          key?: string
          label?: string
          sort_order?: number
          suffix?: string | null
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      site_testimonials: {
        Row: {
          avatar_url: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          quote: string
          rank_label: string | null
          rating: number | null
          region: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          quote: string
          rank_label?: string | null
          rating?: number | null
          region?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          quote?: string
          rank_label?: string | null
          rating?: number | null
          region?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      sms_broadcast_recipients: {
        Row: {
          broadcast_id: string
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          phone: string
          provider_msg_id: string | null
          sent_at: string | null
          status: string
          user_id: string | null
          vars: Json
        }
        Insert: {
          broadcast_id: string
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          phone: string
          provider_msg_id?: string | null
          sent_at?: string | null
          status?: string
          user_id?: string | null
          vars?: Json
        }
        Update: {
          broadcast_id?: string
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          phone?: string
          provider_msg_id?: string | null
          sent_at?: string | null
          status?: string
          user_id?: string | null
          vars?: Json
        }
        Relationships: [
          {
            foreignKeyName: "sms_broadcast_recipients_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "sms_broadcasts"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_broadcasts: {
        Row: {
          audience_filter: Json
          completed_at: string | null
          created_at: string
          created_by: string | null
          failed_count: number
          id: string
          scheduled_at: string | null
          sent_count: number
          started_at: string | null
          status: string
          template_name: string
          title: string
          total_recipients: number
          updated_at: string
          vars_defaults: Json
        }
        Insert: {
          audience_filter?: Json
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          scheduled_at?: string | null
          sent_count?: number
          started_at?: string | null
          status?: string
          template_name: string
          title: string
          total_recipients?: number
          updated_at?: string
          vars_defaults?: Json
        }
        Update: {
          audience_filter?: Json
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          scheduled_at?: string | null
          sent_count?: number
          started_at?: string | null
          status?: string
          template_name?: string
          title?: string
          total_recipients?: number
          updated_at?: string
          vars_defaults?: Json
        }
        Relationships: []
      }
      sms_send_log: {
        Row: {
          broadcast_id: string | null
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          provider_msg_id: string | null
          purpose: string | null
          rendered_body: string | null
          sent_by: string | null
          status: string
          template_name: string
          to_phone: string
          vars: Json
        }
        Insert: {
          broadcast_id?: string | null
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          provider_msg_id?: string | null
          purpose?: string | null
          rendered_body?: string | null
          sent_by?: string | null
          status?: string
          template_name: string
          to_phone: string
          vars?: Json
        }
        Update: {
          broadcast_id?: string | null
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          provider_msg_id?: string | null
          purpose?: string | null
          rendered_body?: string | null
          sent_by?: string | null
          status?: string
          template_name?: string
          to_phone?: string
          vars?: Json
        }
        Relationships: []
      }
      student_batches: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_batches_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "course_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      study_sessions: {
        Row: {
          created_at: string
          id: string
          minutes_studied: number
          questions_attempted: number
          questions_correct: number
          session_date: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          minutes_studied?: number
          questions_attempted?: number
          questions_correct?: number
          session_date?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          minutes_studied?: number
          questions_attempted?: number
          questions_correct?: number
          session_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subtopic_pdfs: {
        Row: {
          course_id: string
          created_at: string
          file_size_kb: number | null
          file_url: string
          id: string
          position: number
          subtopic_id: string | null
          subtopic_label: string | null
          title: string
          topic_id: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          file_size_kb?: number | null
          file_url: string
          id?: string
          position?: number
          subtopic_id?: string | null
          subtopic_label?: string | null
          title: string
          topic_id?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          file_size_kb?: number | null
          file_url?: string
          id?: string
          position?: number
          subtopic_id?: string | null
          subtopic_label?: string | null
          title?: string
          topic_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subtopic_pdfs_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_pdfs_subtopic_id_fkey"
            columns: ["subtopic_id"]
            isOneToOne: false
            referencedRelation: "course_subtopics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_pdfs_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "course_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      subtopic_quiz_attempts: {
        Row: {
          answers: Json | null
          course_id: string | null
          id: string
          passed: boolean | null
          quiz_id: string
          score: number | null
          submitted_at: string
          subtopic_id: string | null
          time_taken_seconds: number | null
          total_marks: number | null
          user_id: string
        }
        Insert: {
          answers?: Json | null
          course_id?: string | null
          id?: string
          passed?: boolean | null
          quiz_id: string
          score?: number | null
          submitted_at?: string
          subtopic_id?: string | null
          time_taken_seconds?: number | null
          total_marks?: number | null
          user_id: string
        }
        Update: {
          answers?: Json | null
          course_id?: string | null
          id?: string
          passed?: boolean | null
          quiz_id?: string
          score?: number | null
          submitted_at?: string
          subtopic_id?: string | null
          time_taken_seconds?: number | null
          total_marks?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subtopic_quiz_attempts_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "subtopic_quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_quiz_attempts_subtopic_id_fkey"
            columns: ["subtopic_id"]
            isOneToOne: false
            referencedRelation: "course_subtopics"
            referencedColumns: ["id"]
          },
        ]
      }
      subtopic_quiz_questions: {
        Row: {
          correct_option: string
          explanation: string | null
          id: string
          marks: number
          negative_marks: number
          option_a: string
          option_b: string
          option_c: string
          option_d: string
          position: number
          question_text: string
          quiz_id: string
        }
        Insert: {
          correct_option: string
          explanation?: string | null
          id?: string
          marks?: number
          negative_marks?: number
          option_a: string
          option_b: string
          option_c: string
          option_d: string
          position?: number
          question_text: string
          quiz_id: string
        }
        Update: {
          correct_option?: string
          explanation?: string | null
          id?: string
          marks?: number
          negative_marks?: number
          option_a?: string
          option_b?: string
          option_c?: string
          option_d?: string
          position?: number
          question_text?: string
          quiz_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subtopic_quiz_questions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "subtopic_quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      subtopic_quizzes: {
        Row: {
          course_id: string
          created_at: string
          description: string | null
          id: string
          pass_percentage: number
          subtopic_id: string | null
          subtopic_label: string | null
          time_limit_minutes: number | null
          title: string
          topic_id: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          description?: string | null
          id?: string
          pass_percentage?: number
          subtopic_id?: string | null
          subtopic_label?: string | null
          time_limit_minutes?: number | null
          title: string
          topic_id?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          description?: string | null
          id?: string
          pass_percentage?: number
          subtopic_id?: string | null
          subtopic_label?: string | null
          time_limit_minutes?: number | null
          title?: string
          topic_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subtopic_quizzes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_quizzes_subtopic_id_fkey"
            columns: ["subtopic_id"]
            isOneToOne: true
            referencedRelation: "course_subtopics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_quizzes_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "course_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      subtopic_video_notes: {
        Row: {
          course_id: string | null
          created_at: string
          id: string
          note_text: string
          subtopic_id: string | null
          updated_at: string
          user_id: string
          video_id: string
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          id?: string
          note_text: string
          subtopic_id?: string | null
          updated_at?: string
          user_id: string
          video_id: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          id?: string
          note_text?: string
          subtopic_id?: string | null
          updated_at?: string
          user_id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subtopic_video_notes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_video_notes_subtopic_id_fkey"
            columns: ["subtopic_id"]
            isOneToOne: false
            referencedRelation: "course_subtopics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_video_notes_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "subtopic_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      subtopic_video_progress: {
        Row: {
          course_id: string | null
          created_at: string
          id: string
          is_completed: boolean
          last_accessed_at: string
          subtopic_id: string | null
          user_id: string
          video_id: string
          watch_time_seconds: number
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          id?: string
          is_completed?: boolean
          last_accessed_at?: string
          subtopic_id?: string | null
          user_id: string
          video_id: string
          watch_time_seconds?: number
        }
        Update: {
          course_id?: string | null
          created_at?: string
          id?: string
          is_completed?: boolean
          last_accessed_at?: string
          subtopic_id?: string | null
          user_id?: string
          video_id?: string
          watch_time_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "subtopic_video_progress_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_video_progress_subtopic_id_fkey"
            columns: ["subtopic_id"]
            isOneToOne: false
            referencedRelation: "course_subtopics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_video_progress_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "subtopic_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      subtopic_videos: {
        Row: {
          course_id: string
          created_at: string
          description: string | null
          duration_label: string | null
          id: string
          is_preview: boolean
          position: number
          subtopic_id: string | null
          subtopic_label: string | null
          thumbnail_url: string | null
          title: string
          topic_id: string | null
          youtube_url: string
          youtube_video_id: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          description?: string | null
          duration_label?: string | null
          id?: string
          is_preview?: boolean
          position?: number
          subtopic_id?: string | null
          subtopic_label?: string | null
          thumbnail_url?: string | null
          title: string
          topic_id?: string | null
          youtube_url: string
          youtube_video_id?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          description?: string | null
          duration_label?: string | null
          id?: string
          is_preview?: boolean
          position?: number
          subtopic_id?: string | null
          subtopic_label?: string | null
          thumbnail_url?: string | null
          title?: string
          topic_id?: string | null
          youtube_url?: string
          youtube_video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subtopic_videos_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_videos_subtopic_id_fkey"
            columns: ["subtopic_id"]
            isOneToOne: false
            referencedRelation: "course_subtopics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subtopic_videos_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "course_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      test_assignments: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          is_active: boolean
          test_id: string
          user_id: string
        }
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          test_id: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          test_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_assignments_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_attempt_answer_snapshots: {
        Row: {
          answer_count: number
          answers: Json
          attempt_id: string
          id: string
          question_statuses: Json
          saved_at: string
          test_id: string
          user_id: string
        }
        Insert: {
          answer_count?: number
          answers?: Json
          attempt_id: string
          id?: string
          question_statuses?: Json
          saved_at?: string
          test_id: string
          user_id: string
        }
        Update: {
          answer_count?: number
          answers?: Json
          attempt_id?: string
          id?: string
          question_statuses?: Json
          saved_at?: string
          test_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_attempt_answer_snapshots_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "test_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      test_attempts: {
        Row: {
          answers: Json | null
          attempt_mode: string | null
          attempted_at: string
          correct_answers: number | null
          created_at: string
          force_submitted_at: string | null
          force_submitted_by: string | null
          id: string
          metadata: Json | null
          percentile: number | null
          question_order: Json | null
          question_statuses: Json | null
          reopened_by: string | null
          reopened_reason: string | null
          result: Json | null
          score: number | null
          started_at: string | null
          status: string
          subject: string | null
          submitted_at: string | null
          test_id: string | null
          test_name: string
          time_override_minutes: number | null
          time_override_started_at: string | null
          time_spent_seconds: number | null
          total_questions: number | null
          user_id: string
        }
        Insert: {
          answers?: Json | null
          attempt_mode?: string | null
          attempted_at?: string
          correct_answers?: number | null
          created_at?: string
          force_submitted_at?: string | null
          force_submitted_by?: string | null
          id?: string
          metadata?: Json | null
          percentile?: number | null
          question_order?: Json | null
          question_statuses?: Json | null
          reopened_by?: string | null
          reopened_reason?: string | null
          result?: Json | null
          score?: number | null
          started_at?: string | null
          status?: string
          subject?: string | null
          submitted_at?: string | null
          test_id?: string | null
          test_name: string
          time_override_minutes?: number | null
          time_override_started_at?: string | null
          time_spent_seconds?: number | null
          total_questions?: number | null
          user_id: string
        }
        Update: {
          answers?: Json | null
          attempt_mode?: string | null
          attempted_at?: string
          correct_answers?: number | null
          created_at?: string
          force_submitted_at?: string | null
          force_submitted_by?: string | null
          id?: string
          metadata?: Json | null
          percentile?: number | null
          question_order?: Json | null
          question_statuses?: Json | null
          reopened_by?: string | null
          reopened_reason?: string | null
          result?: Json | null
          score?: number | null
          started_at?: string | null
          status?: string
          subject?: string | null
          submitted_at?: string | null
          test_id?: string | null
          test_name?: string
          time_override_minutes?: number | null
          time_override_started_at?: string | null
          time_spent_seconds?: number | null
          total_questions?: number | null
          user_id?: string
        }
        Relationships: []
      }
      test_leaderboard_cache: {
        Row: {
          average_score: number | null
          computed_at: string
          ranks: Json
          test_id: string
          topper_score: number | null
          total_attempts: number
        }
        Insert: {
          average_score?: number | null
          computed_at?: string
          ranks?: Json
          test_id: string
          topper_score?: number | null
          total_attempts?: number
        }
        Update: {
          average_score?: number | null
          computed_at?: string
          ranks?: Json
          test_id?: string
          topper_score?: number | null
          total_attempts?: number
        }
        Relationships: [
          {
            foreignKeyName: "test_leaderboard_cache_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: true
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_question_answer_key_log: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          new_correct_answer: Json | null
          old_correct_answer: Json | null
          question_id: string
          reason: string | null
          test_id: string
          updated_attempts: number
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_correct_answer?: Json | null
          old_correct_answer?: Json | null
          question_id: string
          reason?: string | null
          test_id: string
          updated_attempts?: number
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_correct_answer?: Json | null
          old_correct_answer?: Json | null
          question_id?: string
          reason?: string | null
          test_id?: string
          updated_attempts?: number
        }
        Relationships: [
          {
            foreignKeyName: "test_question_answer_key_log_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_question_answer_key_log_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_question_bonus_log: {
        Row: {
          action: string
          created_at: string
          id: string
          marked_by: string
          question_id: string
          test_id: string
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          marked_by: string
          question_id: string
          test_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          marked_by?: string
          question_id?: string
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_question_bonus_log_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_question_bonus_log_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_question_reports: {
        Row: {
          attempt_id: string | null
          created_at: string
          details: string | null
          id: string
          question_id: string
          reason: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          test_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          attempt_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          question_id: string
          reason: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          test_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          attempt_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          question_id?: string
          reason?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          test_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_question_reports_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "test_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_question_reports_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_question_reports_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_questions: {
        Row: {
          answer_format: string | null
          answer_range_max: number | null
          answer_range_min: number | null
          correct_answer: Json
          created_at: string
          difficulty: string | null
          explanation: string | null
          id: string
          import_batch_id: string | null
          is_bonus: boolean
          marks_correct: number | null
          marks_unanswered: number
          marks_wrong: number | null
          match_left: Json | null
          numerical_answer: number | null
          option_images: Json
          options: Json
          partial_marking: boolean
          position: number
          question_image_url: string | null
          question_text: string
          question_type: string
          solution_image_url: string | null
          source_filename: string | null
          stem_image_url: string | null
          sub_topic: string | null
          subject: string | null
          test_id: string
          tolerance: number | null
          topic: string | null
        }
        Insert: {
          answer_format?: string | null
          answer_range_max?: number | null
          answer_range_min?: number | null
          correct_answer: Json
          created_at?: string
          difficulty?: string | null
          explanation?: string | null
          id?: string
          import_batch_id?: string | null
          is_bonus?: boolean
          marks_correct?: number | null
          marks_unanswered?: number
          marks_wrong?: number | null
          match_left?: Json | null
          numerical_answer?: number | null
          option_images?: Json
          options?: Json
          partial_marking?: boolean
          position?: number
          question_image_url?: string | null
          question_text: string
          question_type?: string
          solution_image_url?: string | null
          source_filename?: string | null
          stem_image_url?: string | null
          sub_topic?: string | null
          subject?: string | null
          test_id: string
          tolerance?: number | null
          topic?: string | null
        }
        Update: {
          answer_format?: string | null
          answer_range_max?: number | null
          answer_range_min?: number | null
          correct_answer?: Json
          created_at?: string
          difficulty?: string | null
          explanation?: string | null
          id?: string
          import_batch_id?: string | null
          is_bonus?: boolean
          marks_correct?: number | null
          marks_unanswered?: number
          marks_wrong?: number | null
          match_left?: Json | null
          numerical_answer?: number | null
          option_images?: Json
          options?: Json
          partial_marking?: boolean
          position?: number
          question_image_url?: string | null
          question_text?: string
          question_type?: string
          solution_image_url?: string | null
          source_filename?: string | null
          stem_image_url?: string | null
          sub_topic?: string | null
          subject?: string | null
          test_id?: string
          tolerance?: number | null
          topic?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "test_questions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_reattempt_requests: {
        Row: {
          admin_note: string | null
          attempt_id: string | null
          consumed_at: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          reason: string | null
          status: string
          test_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          admin_note?: string | null
          attempt_id?: string | null
          consumed_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          reason?: string | null
          status?: string
          test_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          attempt_id?: string | null
          consumed_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          reason?: string | null
          status?: string
          test_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_reattempt_requests_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "test_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_reattempt_requests_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_result_exclusions: {
        Row: {
          created_at: string
          excluded_by: string | null
          reason: string | null
          test_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          excluded_by?: string | null
          reason?: string | null
          test_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          excluded_by?: string | null
          reason?: string | null
          test_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_result_exclusions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_series: {
        Row: {
          centre_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          description_html: string | null
          discount_percent: number | null
          duration_months: number | null
          features: string[] | null
          id: string
          included_services: string[]
          is_featured: boolean
          is_global: boolean
          is_published: boolean
          language: string | null
          mode: string | null
          original_price: number | null
          price: number
          short_description: string | null
          slug: string
          sort_order: number
          subject: string | null
          subjects_covered: string[]
          target_exam: string | null
          thumbnail_url: string | null
          title: string
          total_tests: number
          updated_at: string
        }
        Insert: {
          centre_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          description_html?: string | null
          discount_percent?: number | null
          duration_months?: number | null
          features?: string[] | null
          id?: string
          included_services?: string[]
          is_featured?: boolean
          is_global?: boolean
          is_published?: boolean
          language?: string | null
          mode?: string | null
          original_price?: number | null
          price?: number
          short_description?: string | null
          slug: string
          sort_order?: number
          subject?: string | null
          subjects_covered?: string[]
          target_exam?: string | null
          thumbnail_url?: string | null
          title: string
          total_tests?: number
          updated_at?: string
        }
        Update: {
          centre_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          description_html?: string | null
          discount_percent?: number | null
          duration_months?: number | null
          features?: string[] | null
          id?: string
          included_services?: string[]
          is_featured?: boolean
          is_global?: boolean
          is_published?: boolean
          language?: string | null
          mode?: string | null
          original_price?: number | null
          price?: number
          short_description?: string | null
          slug?: string
          sort_order?: number
          subject?: string | null
          subjects_covered?: string[]
          target_exam?: string | null
          thumbnail_url?: string | null
          title?: string
          total_tests?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_series_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      test_series_images: {
        Row: {
          alt: string | null
          created_at: string
          id: string
          image_url: string
          is_active: boolean
          link: string | null
          sort_order: number
          test_series_id: string
          updated_at: string
        }
        Insert: {
          alt?: string | null
          created_at?: string
          id?: string
          image_url: string
          is_active?: boolean
          link?: string | null
          sort_order?: number
          test_series_id: string
          updated_at?: string
        }
        Update: {
          alt?: string | null
          created_at?: string
          id?: string
          image_url?: string
          is_active?: boolean
          link?: string | null
          sort_order?: number
          test_series_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_series_images_test_series_id_fkey"
            columns: ["test_series_id"]
            isOneToOne: false
            referencedRelation: "test_series"
            referencedColumns: ["id"]
          },
        ]
      }
      test_series_registrations: {
        Row: {
          city: string | null
          class_level: string
          created_at: string
          email: string
          full_name: string
          id: string
          notes: string | null
          order_id: string | null
          parent_name: string | null
          parent_phone: string | null
          phone: string
          school_name: string | null
          state: string | null
          status: string
          target_exam: string | null
          test_series_id: string
          test_series_title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          city?: string | null
          class_level: string
          created_at?: string
          email: string
          full_name: string
          id?: string
          notes?: string | null
          order_id?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          phone: string
          school_name?: string | null
          state?: string | null
          status?: string
          target_exam?: string | null
          test_series_id: string
          test_series_title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          city?: string | null
          class_level?: string
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          notes?: string | null
          order_id?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          phone?: string
          school_name?: string | null
          state?: string | null
          status?: string
          target_exam?: string | null
          test_series_id?: string
          test_series_title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_series_registrations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_series_registrations_test_series_id_fkey"
            columns: ["test_series_id"]
            isOneToOne: false
            referencedRelation: "test_series"
            referencedColumns: ["id"]
          },
        ]
      }
      test_support_queries: {
        Row: {
          attempt_id: string | null
          created_at: string
          id: string
          message: string
          question_id: string | null
          question_position: number | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          test_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          attempt_id?: string | null
          created_at?: string
          id?: string
          message: string
          question_id?: string | null
          question_position?: number | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          test_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          attempt_id?: string | null
          created_at?: string
          id?: string
          message?: string
          question_id?: string | null
          question_position?: number | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          test_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_support_queries_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "test_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_support_queries_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_support_queries_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      tests: {
        Row: {
          allows_digital_mode: boolean
          allows_kiosk_mode: boolean
          auto_release: boolean
          cbt_allowed_batch_ids: string[]
          cbt_enabled: boolean
          cbt_token: string | null
          centre_id: string | null
          correct_marks: number
          course_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          duration_minutes: number
          ends_at: string | null
          exam_pattern: string
          id: string
          import_method: string
          instructions_image_url: string | null
          is_global: boolean
          is_published: boolean
          open_window_minutes: number | null
          option_label_style: string | null
          paper_group_id: string | null
          paper_label: string | null
          partial_marking_scheme: string | null
          results_released_at: string | null
          section_instructions: Json | null
          shuffle_questions: boolean
          slug: string
          solution_pdf_path: string | null
          solution_pdf_uploaded_at: string | null
          solution_pdf_url: string | null
          starts_at: string | null
          subjects: string[] | null
          test_mode: string
          test_type: string
          title: string
          total_marks: number
          total_questions: number
          updated_at: string
          visibility: string
          wrong_marks: number
        }
        Insert: {
          allows_digital_mode?: boolean
          allows_kiosk_mode?: boolean
          auto_release?: boolean
          cbt_allowed_batch_ids?: string[]
          cbt_enabled?: boolean
          cbt_token?: string | null
          centre_id?: string | null
          correct_marks?: number
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          ends_at?: string | null
          exam_pattern?: string
          id?: string
          import_method?: string
          instructions_image_url?: string | null
          is_global?: boolean
          is_published?: boolean
          open_window_minutes?: number | null
          option_label_style?: string | null
          paper_group_id?: string | null
          paper_label?: string | null
          partial_marking_scheme?: string | null
          results_released_at?: string | null
          section_instructions?: Json | null
          shuffle_questions?: boolean
          slug: string
          solution_pdf_path?: string | null
          solution_pdf_uploaded_at?: string | null
          solution_pdf_url?: string | null
          starts_at?: string | null
          subjects?: string[] | null
          test_mode?: string
          test_type?: string
          title: string
          total_marks?: number
          total_questions?: number
          updated_at?: string
          visibility?: string
          wrong_marks?: number
        }
        Update: {
          allows_digital_mode?: boolean
          allows_kiosk_mode?: boolean
          auto_release?: boolean
          cbt_allowed_batch_ids?: string[]
          cbt_enabled?: boolean
          cbt_token?: string | null
          centre_id?: string | null
          correct_marks?: number
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          ends_at?: string | null
          exam_pattern?: string
          id?: string
          import_method?: string
          instructions_image_url?: string | null
          is_global?: boolean
          is_published?: boolean
          open_window_minutes?: number | null
          option_label_style?: string | null
          paper_group_id?: string | null
          paper_label?: string | null
          partial_marking_scheme?: string | null
          results_released_at?: string | null
          section_instructions?: Json | null
          shuffle_questions?: boolean
          slug?: string
          solution_pdf_path?: string | null
          solution_pdf_uploaded_at?: string | null
          solution_pdf_url?: string | null
          starts_at?: string | null
          subjects?: string[] | null
          test_mode?: string
          test_type?: string
          title?: string
          total_marks?: number
          total_questions?: number
          updated_at?: string
          visibility?: string
          wrong_marks?: number
        }
        Relationships: [
          {
            foreignKeyName: "tests_centre_id_fkey"
            columns: ["centre_id"]
            isOneToOne: false
            referencedRelation: "centres"
            referencedColumns: ["id"]
          },
        ]
      }
      toppers: {
        Row: {
          batch_year: number | null
          category: string | null
          city: string | null
          company: string | null
          created_at: string
          created_by: string | null
          current_position: string | null
          exam: string
          id: string
          is_alumni: boolean
          is_featured: boolean
          is_published: boolean
          name: string
          photo_url: string | null
          quote: string | null
          rank_label: string | null
          score: string | null
          sort_order: number
          story: string | null
          updated_at: string
          year: number | null
        }
        Insert: {
          batch_year?: number | null
          category?: string | null
          city?: string | null
          company?: string | null
          created_at?: string
          created_by?: string | null
          current_position?: string | null
          exam: string
          id?: string
          is_alumni?: boolean
          is_featured?: boolean
          is_published?: boolean
          name: string
          photo_url?: string | null
          quote?: string | null
          rank_label?: string | null
          score?: string | null
          sort_order?: number
          story?: string | null
          updated_at?: string
          year?: number | null
        }
        Update: {
          batch_year?: number | null
          category?: string | null
          city?: string | null
          company?: string | null
          created_at?: string
          created_by?: string | null
          current_position?: string | null
          exam?: string
          id?: string
          is_alumni?: boolean
          is_featured?: boolean
          is_published?: boolean
          name?: string
          photo_url?: string | null
          quote?: string | null
          rank_label?: string | null
          score?: string | null
          sort_order?: number
          story?: string | null
          updated_at?: string
          year?: number | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      public_alumni_submissions: {
        Row: {
          batch_year: number | null
          college_joined: string | null
          company: string | null
          created_at: string | null
          current_position: string | null
          exam: string | null
          full_name: string | null
          id: string | null
          photo_url: string | null
          rank_label: string | null
          selection_year: string | null
          status: string | null
          story: string | null
          stream_taken: string | null
        }
        Insert: {
          batch_year?: number | null
          college_joined?: string | null
          company?: string | null
          created_at?: string | null
          current_position?: string | null
          exam?: string | null
          full_name?: string | null
          id?: string | null
          photo_url?: string | null
          rank_label?: string | null
          selection_year?: string | null
          status?: string | null
          story?: string | null
          stream_taken?: string | null
        }
        Update: {
          batch_year?: number | null
          college_joined?: string | null
          company?: string | null
          created_at?: string | null
          current_position?: string | null
          exam?: string | null
          full_name?: string | null
          id?: string | null
          photo_url?: string | null
          rank_label?: string | null
          selection_year?: string | null
          status?: string | null
          story?: string | null
          stream_taken?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      set_signup_approval: {
        Args: { _approve: boolean; _user_ids: string[] }
        Returns: number
      }
      set_question_fingerprints: {
        Args: { _rows: Json }
        Returns: number
      }
      _backfill_subject_metadata_for_attempt: {
        Args: { _attempt_id: string }
        Returns: undefined
      }
      _jsonb_answer_has_selection: { Args: { _answer: Json }; Returns: boolean }
      _recompute_attempt: { Args: { _attempt_id: string }; Returns: undefined }
      admin_emails_for_user_ids: {
        Args: { _user_ids: string[] }
        Returns: {
          email: string
          user_id: string
        }[]
      }
      admin_force_submit_pending: { Args: { _test_id: string }; Returns: Json }
      admin_get_lessons_full: {
        Args: { _course_id: string }
        Returns: {
          id: string
          video_url: string
        }[]
      }
      admin_get_question_bank_full: {
        Args: { _ids: string[] }
        Returns: {
          correct_answer: Json
          explanation: string
          id: string
          numerical_answer: number
        }[]
      }
      admin_get_school_contacts: {
        Args: { _school_ids?: string[] }
        Returns: {
          contact_email: string
          contact_person: string
          contact_phone: string
          id: string
        }[]
      }
      admin_check_test_images: {
        Args: { _test_ids: string[] }
        Returns: {
          broken_questions: number
          missing_refs: number
          test_id: string
          total_refs: number
        }[]
      }
      published_test_ids: {
        Args: { _test_ids: string[] }
        Returns: { id: string }[]
      }
      rescore_test: {
        Args: { _note?: string; _test_id: string }
        Returns: Json
      }
      rescore_test_if_pending: {
        Args: { _test_id: string }
        Returns: Json
      }
      admin_save_test_questions: {
        Args: { _rows: Json; _test_id: string }
        Returns: Json
      }
      admin_get_test_questions_full: {
        Args: { _test_id: string }
        Returns: {
          correct_answer: Json
          explanation: string
          id: string
          numerical_answer: number
        }[]
      }
      admin_get_test_series_order_registrations: {
        Args: never
        Returns: {
          city: string
          class_level: string
          email: string
          father_name: string
          full_name: string
          item_id: string
          item_title: string
          oi_created_at: string
          order_created_at: string
          order_id: string
          order_item_id: string
          order_status: string
          order_total: number
          parent_phone: string
          phone: string
          shipping_city: string
          shipping_name: string
          shipping_phone: string
          shipping_state: string
          state: string
          target_exam: string
          unit_price: number
          user_id: string
        }[]
      }
      admin_recompute_test_attempt: {
        Args: { _attempt_id: string }
        Returns: Json
      }
      admin_reopen_attempt: {
        Args: {
          _attempt_id: string
          _extra_minutes: number
          _fresh: boolean
          _reason: string
        }
        Returns: Json
      }
      admin_set_question_bonus: {
        Args: { _bonus: boolean; _question_id: string }
        Returns: Json
      }
      admin_set_user_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      admin_test_not_attempted: {
        Args: { _test_id: string }
        Returns: {
          batch_id: string
          batch_name: string
          full_name: string
          roll_number: string
          user_id: string
        }[]
      }
      admin_test_result_sheet: {
        Args: { _test_id: string }
        Returns: {
          batch_code: string
          batch_id: string
          batch_name: string
          full_name: string
          percentage: number
          rank_label: string
          rank_num: number
          roll_number: string
          status: string
          subjects: Json
          total_score: number
          user_id: string
        }[]
      }
      admin_toggle_result_exclusion: {
        Args: {
          _exclude: boolean
          _reason?: string
          _test_id: string
          _user_id: string
        }
        Returns: Json
      }
      admin_update_question_answer_key: {
        Args: {
          _new_correct_answer: Json
          _question_id: string
          _reason?: string
        }
        Returns: Json
      }
      assign_roll_number: { Args: { _centre_id: string }; Returns: string }
      check_roll_number: {
        Args: { _roll: string; _centre_id?: string | null; _exclude_user?: string | null }
        Returns: Json
      }
      can_reattempt_test: {
        Args: { _test_id: string; _user_id: string }
        Returns: boolean
      }
      cbt_live_tests_for_batch: {
        Args: { _batch_id: string }
        Returns: {
          description: string
          duration_minutes: number
          ends_at: string
          id: string
          starts_at: string
          subjects: string[]
          title: string
          total_marks: number
          total_questions: number
        }[]
      }
      cbt_live_tests_for_me: {
        Args: never
        Returns: {
          description: string
          duration_minutes: number
          ends_at: string
          id: string
          starts_at: string
          subjects: string[]
          title: string
          total_marks: number
          total_questions: number
        }[]
      }
      cbt_lookup_student: {
        Args: { _phone: string; _roll: string }
        Returns: {
          batch_id: string
          full_name: string
          phone: string
          user_id: string
        }[]
      }
      cbt_test_by_token: {
        Args: { _token: string }
        Returns: {
          cbt_allowed_batch_ids: string[]
          description: string
          duration_minutes: number
          ends_at: string
          id: string
          starts_at: string
          title: string
          total_marks: number
          total_questions: number
        }[]
      }
      cbt_verify_password: {
        Args: { _password: string; _roll: string }
        Returns: {
          batch_id: string
          full_name: string
          user_id: string
        }[]
      }
      centre_assign_test_batches: {
        Args: { _batch_ids: string[]; _test_id: string }
        Returns: undefined
      }
      centre_update_student_batch: {
        Args: { _batch_id: string; _user_id: string }
        Returns: undefined
      }
      create_standard_batches: {
        Args: { _centre_id: string }
        Returns: undefined
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      enquiry_recently_submitted: {
        Args: { _email: string; _phone: string }
        Returns: boolean
      }
      get_attempt_response_sheet: {
        Args: { _attempt_id: string }
        Returns: Json
      }
      get_boost_admit_card: { Args: { _id: string }; Returns: string }
      get_chapter_quiz_answers: {
        Args: { _quiz_id: string }
        Returns: {
          correct_index: number
          explanation: string
          id: string
        }[]
      }
      get_lesson_video_url: { Args: { _lesson_id: string }; Returns: string }
      get_live_class_join_url: {
        Args: { _class_id: string }
        Returns: {
          meeting_url: string
          recording_url: string
        }[]
      }
      get_own_profile_lock_fields: {
        Args: never
        Returns: {
          batch_id: string
          centre_id: string
          is_bansal_offline_student: boolean
          roll_number: string
          school_id: string
        }[]
      }
      get_profile_lock_fields: {
        Args: { _user_id: string }
        Returns: {
          centre_id: string
          is_bansal_offline_student: boolean
          roll_number: string
          school_id: string
        }[]
      }
      get_test_question_answers: {
        Args: { _test_id: string }
        Returns: {
          correct_answer: Json
          explanation: string
          id: string
          numerical_answer: number
          question_type: string
          tolerance: number
        }[]
      }
      get_test_rank: { Args: { _attempt_id: string }; Returns: Json }
      get_test_result_bundle: { Args: { _attempt_id: string }; Returns: Json }
      get_user_streak: { Args: { _user_id: string }; Returns: number }
      admin_enroll_students: {
        Args: { _course_id: string; _user_ids: string[] }
        Returns: number
      }
      has_course_access: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      has_permission:
        | {
            Args: { _action: string; _module: string; _user_id: string }
            Returns: boolean
          }
        | {
            Args: {
              _action: string
              _centre_id?: string
              _module: string
              _user_id: string
            }
            Returns: boolean
          }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_or_super: { Args: { _user_id: string }; Returns: boolean }
      is_any_center_staff: { Args: { _user_id: string }; Returns: boolean }
      is_any_centre_staff: { Args: { _user_id: string }; Returns: boolean }
      is_center_staff: {
        Args: { _center_id: string; _user_id: string }
        Returns: boolean
      }
      is_centre_admin_of: {
        Args: { _centre_id: string; _user_id: string }
        Returns: boolean
      }
      is_centre_staff: {
        Args: { _centre_id: string; _user_id: string }
        Returns: boolean
      }
      is_centre_staff_for_student: {
        Args: { _student_id: string; _user_id: string }
        Returns: boolean
      }
      is_centre_staff_via_student_batch: {
        Args: {
          _action: string
          _module: string
          _staff_id: string
          _student_id: string
        }
        Returns: boolean
      }
      is_centre_suspended_for_user: {
        Args: { _user_id: string }
        Returns: boolean
      }
      is_hq_centre_admin: { Args: { _user_id: string }; Returns: boolean }
      is_phone_registered: { Args: { p_phone: string }; Returns: boolean }
      link_test_series_registration_order: {
        Args: { p_order_id: string; p_registration_id: string }
        Returns: undefined
      }
      lookup_user_id_by_email: { Args: { _email: string }; Returns: string }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      noop_manage_center_admin_marker: { Args: never; Returns: boolean }
      notify_admins: {
        Args: { _body: string; _link: string; _title: string; _type: string }
        Returns: undefined
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      refresh_test_leaderboard: {
        Args: { _test_id: string }
        Returns: undefined
      }
      restore_attempt_from_snapshot: {
        Args: { _attempt_id: string }
        Returns: Json
      }
      save_test_attempt_delta: {
        Args: {
          _answer_changes?: Json
          _attempt_id: string
          _clear_ids?: string[]
          _status_changes?: Json
          _tab_switches?: number
          _time_spent?: number
        }
        Returns: Json
      }
      score_test_attempt: { Args: { _attempt_id: string }; Returns: Json }
      slugify_text: { Args: { input: string }; Returns: string }
      submit_test_attempt: { Args: { _attempt_id: string }; Returns: Json }
      test_results_released: { Args: { _test_id: string }; Returns: boolean }
      upcoming_live_class_reminders: {
        Args: { _lookahead_minutes?: number }
        Returns: {
          class_id: string
          class_title: string
          educator_name: string
          starts_at: string
          subject: string
          user_email: string
          user_id: string
          user_name: string
        }[]
      }
    }
    Enums: {
      app_role:
        | "super_admin"
        | "admin"
        | "student"
        | "teacher"
        | "mentor"
        | "center_admin"
      batch_visibility: "global" | "centre_specific" | "disabled"
      student_status: "active" | "inactive" | "passed_out" | "dropped"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: [
        "super_admin",
        "admin",
        "student",
        "teacher",
        "mentor",
        "center_admin",
      ],
      batch_visibility: ["global", "centre_specific", "disabled"],
      student_status: ["active", "inactive", "passed_out", "dropped"],
    },
  },
} as const
