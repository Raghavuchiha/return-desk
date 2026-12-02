CREATE TABLE public.return_photos (
    request_id INTEGER PRIMARY KEY REFERENCES public.return_requests(id),
    content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    image_bytes BYTEA NOT NULL CHECK (octet_length(image_bytes) BETWEEN 1 AND 2097152)
);

ALTER TABLE public.return_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.return_photos FROM PUBLIC, anon, authenticated;
