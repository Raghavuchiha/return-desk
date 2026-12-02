ALTER TABLE public.return_requests
    ADD COLUMN rejection_reason TEXT,
    ADD CONSTRAINT return_rejection_reason_valid CHECK (
        rejection_reason IS NULL OR (
            status = 'Rejected'
            AND char_length(btrim(rejection_reason)) BETWEEN 1 AND 2000
        )
    );

CREATE TABLE public.staff_roles (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('agent', 'reviewer'))
);

CREATE TABLE public.return_activity (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id INTEGER NOT NULL REFERENCES public.return_requests(id),
    actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL CHECK (
        action IN ('created', 'edited', 'status_changed', 'note_added', 'removed')
    ),
    previous_status VARCHAR(20),
    new_status VARCHAR(20),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX return_activity_chronological
    ON public.return_activity (request_id, created_at, id);

ALTER TABLE public.staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_activity ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.staff_roles, public.return_activity FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.return_activity_id_seq FROM PUBLIC, anon, authenticated;
