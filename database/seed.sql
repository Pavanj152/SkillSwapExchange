-- SkillSwap: Seed Data
-- Run AFTER schema.sql in Supabase SQL Editor.
-- Demo Credentials:
--   Admin:   admin@skillswap.edu   / Admin@123
--   Teacher: teacher@skillswap.edu / Teacher@123
--   Student: student@skillswap.edu / Student@123

-- 1. CATEGORIES
INSERT INTO categories (id, name, slug, description, icon, is_active) VALUES
  ('11111111-1111-1111-1111-111111111101', 'Programming', 'programming', 'Core programming languages, paradigms, and problem solving.', 'code', TRUE),
  ('11111111-1111-1111-1111-111111111102', 'Web Development', 'web-development', 'Frontend, backend, REST APIs, and modern full-stack architectures.', 'globe', TRUE),
  ('11111111-1111-1111-1111-111111111103', 'AI & Machine Learning', 'ai-ml', 'Neural networks, supervised learning, and data science foundations.', 'cpu', TRUE),
  ('11111111-1111-1111-1111-111111111104', 'Database Management', 'database-management', 'Relational modeling, SQL optimization, indexing, and transactions.', 'database', TRUE),
  ('11111111-1111-1111-1111-111111111105', 'Data Structures & Algorithms', 'dsa', 'Trees, graphs, dynamic programming, and complexity analysis.', 'git-branch', TRUE),
  ('11111111-1111-1111-1111-111111111106', 'Computer Networks', 'computer-networks', 'TCP/IP, HTTP, DNS, routing, and network security.', 'wifi', TRUE),
  ('11111111-1111-1111-1111-111111111107', 'Communication Skills', 'communication-skills', 'Technical writing, presentations, and interview readiness.', 'message-square', TRUE),
  ('11111111-1111-1111-1111-111111111108', 'Design & Creativity', 'design-creativity', 'UI/UX principles, design systems, and visual storytelling.', 'pen-tool', TRUE)
ON CONFLICT (slug) DO NOTHING;

-- 2. SKILLS
INSERT INTO skills (id, category_id, name, slug, description) VALUES
  ('22222222-2222-2222-2222-222222222201', '11111111-1111-1111-1111-111111111105', 'Graph Algorithms', 'graph-algorithms', 'Master BFS, DFS, shortest paths, and topological sorting.'),
  ('22222222-2222-2222-2222-222222222202', '11111111-1111-1111-1111-111111111104', 'PostgreSQL & Indexing', 'postgresql-indexing', 'Write fast queries using B-Tree, GIN indexes, and EXPLAIN ANALYZE.'),
  ('22222222-2222-2222-2222-222222222203', '11111111-1111-1111-1111-111111111102', 'Modern JavaScript (ES6+)', 'modern-javascript', 'Async/await, closures, modules, and DOM architecture.'),
  ('22222222-2222-2222-2222-222222222204', '11111111-1111-1111-1111-111111111101', 'Python Fundamentals', 'python-fundamentals', 'Clean Pythonic code, comprehensions, and OOP.'),
  ('22222222-2222-2222-2222-222222222205', '11111111-1111-1111-1111-111111111103', 'Intro to Neural Networks', 'intro-neural-networks', 'Perceptrons, backpropagation, and activation functions.')
ON CONFLICT (slug) DO NOTHING;

-- 3. USERS (Admin, Verified Teacher, Student)
-- Passwords hashed with bcryptjs (10 rounds):
-- Admin@123, Teacher@123, Student@123
INSERT INTO users (id, full_name, email, password_hash, role, is_verified_teacher, is_email_verified, college_name, department, year_of_study, bio, streak_count, last_active_date) VALUES
  (
    '33333333-3333-3333-3333-333333333301',
    'Dr. Ananya Rao',
    'admin@skillswap.edu',
    '$2a$10$KdPGnpj9j8ICL4Py0yByK.r4Jgp/Rjwb6vX1AYy2U268cpXfJO/hy',
    'admin',
    TRUE,
    TRUE,
    'SJCIT Institute of Technology',
    'Computer Science & Engineering',
    NULL,
    'Platform Administrator & Academic Coordinator at SkillSwap.',
    5,
    CURRENT_DATE
  ),
  (
    '33333333-3333-3333-3333-333333333302',
    'Rohan Sharma',
    'teacher@skillswap.edu',
    '$2a$10$fk7rn2f.xlUZ65SACns5FOaSWE2/mmF5ea29K49j9h//5Zyz3KRmC',
    'teacher',
    TRUE,
    TRUE,
    'SJCIT Institute of Technology',
    'Computer Science & Engineering',
    4,
    'Final-year CS peer mentor specializing in Algorithms, PostgreSQL, and Backend Systems.',
    12,
    CURRENT_DATE
  ),
  (
    '33333333-3333-3333-3333-333333333303',
    'Meera Nair',
    'student@skillswap.edu',
    '$2a$10$iOKZ1QeUrNfZZw/j2FkUKuvIz6IGj/JvRvIXJ4LVOz9Y2DWlbItFO',
    'student',
    FALSE,
    TRUE,
    'SJCIT Institute of Technology',
    'Information Science',
    2,
    'Second-year student exploring graph algorithms and full-stack web development.',
    3,
    CURRENT_DATE
  )
ON CONFLICT (email) DO NOTHING;

-- Student Skill Interests
INSERT INTO user_skill_interests (user_id, skill_id) VALUES
  ('33333333-3333-3333-3333-333333333303', '22222222-2222-2222-2222-222222222201'),
  ('33333333-3333-3333-3333-333333333303', '22222222-2222-2222-2222-222222222202')
ON CONFLICT DO NOTHING;

-- 4. SAMPLE CONCEPT 1: Breadth-First Search (BFS)
INSERT INTO concepts (id, skill_id, category_id, teacher_id, title, slug, summary, difficulty, order_index, tags, approval_status, average_rating, ratings_count, views_count) VALUES
  (
    '44444444-4444-4444-4444-444444444401',
    '22222222-2222-2222-2222-222222222201',
    '11111111-1111-1111-1111-111111111105',
    '33333333-3333-3333-3333-333333333302',
    'Breadth-First Search (BFS) & Shortest Paths',
    'breadth-first-search-bfs',
    'Understand level-order graph traversal using a Queue and find shortest paths in unweighted graphs.',
    'Beginner',
    1,
    ARRAY['graphs', 'bfs', 'queue', 'shortest-path'],
    'published',
    4.80,
    1,
    42
  )
ON CONFLICT (slug) DO NOTHING;

INSERT INTO videos (concept_id, teacher_id, title, description, video_url, thumbnail_url, duration_seconds, captions) VALUES
  (
    '44444444-4444-4444-4444-444444444401',
    '33333333-3333-3333-3333-333333333302',
    'Visualizing BFS Level-by-Level',
    'Step-by-step animation of how a FIFO queue explores neighbors layer by layer.',
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    NULL,
    15,
    '[]'::jsonb
  )
ON CONFLICT (concept_id) DO NOTHING;

INSERT INTO written_explanations (concept_id, teacher_id, title, content_markdown, diagrams, code_snippets, downloadable_notes, estimated_read_minutes) VALUES
  (
    '44444444-4444-4444-4444-444444444401',
    '33333333-3333-3333-3333-333333333302',
    'Breadth-First Search: Theory, Complexity & Implementation',
    E'## What is Breadth-First Search (BFS)?\n\nBreadth-First Search (**BFS**) is a fundamental graph traversal algorithm that explores vertices **layer by layer** starting from a chosen source node.\n\n### Core Intuition\n1. Start at the source vertex `S`, mark it as **visited**, and push it into a **FIFO Queue**.\n2. While the queue is not empty:\n   - Pop the front vertex `u`.\n   - Inspect every unvisited neighbor `v` of `u`, mark `v` visited, and push `v` to the back of the queue.\n\n### Why BFS Guarantees Shortest Paths (Unweighted)\nBecause BFS visits all nodes at distance `d` before visiting any node at distance `d + 1`, the first time a node is reached gives its **minimum edge-count distance** from `S`.\n\n### Time & Space Complexity\n- **Time Complexity:** `O(V + E)` using an adjacency list.\n- **Space Complexity:** `O(V)` for the `visited` set and queue.',
    '[{"title":"BFS Layer Traversal","caption":"Nodes at distance 1 are all visited before distance 2."}]'::jsonb,
    '[{"language":"javascript","title":"BFS in JavaScript","code":"function bfs(adj, start) {\n  const visited = new Set([start]);\n  const queue = [start];\n  const order = [];\n\n  while (queue.length > 0) {\n    const node = queue.shift();\n    order.push(node);\n    for (const neighbor of adj[node] || []) {\n      if (!visited.has(neighbor)) {\n        visited.add(neighbor);\n        queue.push(neighbor);\n      }\n    }\n  }\n  return order;\n}"}]'::jsonb,
    '[]'::jsonb,
    6
  )
ON CONFLICT (concept_id) DO NOTHING;

INSERT INTO quizzes (id, concept_id, teacher_id, title, instructions, time_limit_minutes, total_marks, passing_percentage, allow_retakes, max_attempts, is_published) VALUES
  (
    '55555555-5555-5555-5555-555555555501',
    '44444444-4444-4444-4444-444444444401',
    '33333333-3333-3333-3333-333333333302',
    'BFS Mastery Check',
    'Answer all 5 questions covering BFS data structures, complexity, and shortest-path properties.',
    10,
    10,
    60,
    TRUE,
    0,
    TRUE
  )
ON CONFLICT (concept_id) DO NOTHING;

INSERT INTO questions (quiz_id, question_type, prompt, options, correct_answer, explanation, marks, order_index) VALUES
  (
    '55555555-5555-5555-5555-555555555501',
    'mcq',
    'Which data structure does Breadth-First Search (BFS) use to track the next vertex to visit?',
    '["Stack (LIFO)", "Queue (FIFO)", "Priority Queue", "Binary Search Tree"]'::jsonb,
    '"Queue (FIFO)"'::jsonb,
    'BFS uses a First-In, First-Out (FIFO) Queue so vertices are explored in order of their distance from the source.',
    2,
    1
  ),
  (
    '55555555-5555-5555-5555-555555555501',
    'true_false',
    'True or False: BFS always finds the shortest path in a weighted graph with positive edge weights.',
    '["True", "False"]'::jsonb,
    '"False"'::jsonb,
    'BFS finds the shortest path only in unweighted graphs (or equal-weight graphs). Weighted graphs require Dijkstra or Bellman-Ford.',
    2,
    2
  ),
  (
    '55555555-5555-5555-5555-555555555501',
    'fill_blank',
    'Using an adjacency list, the time complexity of BFS on a graph with V vertices and E edges is O(____).',
    '[]'::jsonb,
    '"V + E"'::jsonb,
    'Every vertex is enqueued at most once and every edge is inspected at most twice (undirected) or once (directed), giving O(V + E).',
    2,
    3
  ),
  (
    '55555555-5555-5555-5555-555555555501',
    'matching',
    'Match each graph concept with its role in BFS:',
    '{"left":["Visited Set","FIFO Queue","Adjacency List"],"right":["Stores neighbors of each vertex","Prevents revisiting cycles","Maintains level-order frontier"]}'::jsonb,
    '{"Visited Set":"Prevents revisiting cycles","FIFO Queue":"Maintains level-order frontier","Adjacency List":"Stores neighbors of each vertex"}'::jsonb,
    'The visited set avoids infinite loops, the queue keeps level order, and the adjacency list stores edges.',
    2,
    4
  ),
  (
    '55555555-5555-5555-5555-555555555501',
    'short_answer',
    'Why must we mark a vertex as visited when pushing it to the queue rather than when popping it?',
    '[]'::jsonb,
    '{"keywords":["duplicate","multiple","queue","once"]}'::jsonb,
    'Marking on enqueue prevents the same vertex from being pushed multiple times by different neighbors before it is popped.',
    2,
    5
  );

-- 5. SAMPLE CONCEPT 2: PostgreSQL B-Tree & GIN Indexing
INSERT INTO concepts (id, skill_id, category_id, teacher_id, title, slug, summary, difficulty, order_index, tags, approval_status, average_rating, ratings_count, views_count) VALUES
  (
    '44444444-4444-4444-4444-444444444402',
    '22222222-2222-2222-2222-222222222202',
    '11111111-1111-1111-1111-111111111104',
    '33333333-3333-3333-3333-333333333302',
    'PostgreSQL B-Tree & GIN Indexes Explained',
    'postgresql-btree-gin-indexes',
    'Learn how PostgreSQL accelerates equality, range, array, and full-text search queries with B-Tree and GIN indexes.',
    'Intermediate',
    1,
    ARRAY['postgresql', 'indexes', 'gin', 'performance'],
    'published',
    5.00,
    1,
    31
  )
ON CONFLICT (slug) DO NOTHING;

INSERT INTO videos (concept_id, teacher_id, title, description, video_url, thumbnail_url, duration_seconds, captions) VALUES
  (
    '44444444-4444-4444-4444-444444444402',
    '33333333-3333-3333-3333-333333333302',
    'How PostgreSQL Indexes Work Under the Hood',
    'Comparing Sequential Scans vs Index Scans using B-Tree and GIN.',
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    NULL,
    15,
    '[]'::jsonb
  )
ON CONFLICT (concept_id) DO NOTHING;

INSERT INTO written_explanations (concept_id, teacher_id, title, content_markdown, diagrams, code_snippets, downloadable_notes, estimated_read_minutes) VALUES
  (
    '44444444-4444-4444-4444-444444444402',
    '33333333-3333-3333-3333-333333333302',
    'Choosing Between B-Tree and GIN Indexes in PostgreSQL',
    E'## Why Indexes Matter\n\nWithout an index, PostgreSQL performs a **Sequential Scan**, reading every row on disk. An index creates an auxiliary lookup structure that reduces query time from `O(N)` to `O(log N)`.\n\n### 1. B-Tree Index (Default)\nBest for scalar columns with `=`, `<`, `>`, `BETWEEN`, and `ORDER BY`.\n\n### 2. GIN (Generalized Inverted Index)\nBest for **composite values** where you search inside elements:\n- `TSVECTOR` for Full-Text Search\n- `TEXT[]` arrays (`@>`, `&&`)\n- `JSONB` documents\n\n### Trade-off\nIndexes speed up `SELECT` queries, but slightly slow down `INSERT`/`UPDATE`/`DELETE` because PostgreSQL must keep the index updated.',
    '[{"title":"B-Tree vs GIN","caption":"B-Tree maps sorted scalar keys; GIN maps inverted elements to row IDs."}]'::jsonb,
    '[{"language":"sql","title":"Creating B-Tree and GIN Indexes","code":"-- Standard B-Tree composite index\nCREATE INDEX idx_progress_recent\nON learning_progress (student_id, last_accessed_at DESC);\n\n-- GIN index for Full-Text Search\nCREATE INDEX idx_concepts_search\nON concepts USING GIN (search_vector);"}]'::jsonb,
    '[]'::jsonb,
    7
  )
ON CONFLICT (concept_id) DO NOTHING;

INSERT INTO quizzes (id, concept_id, teacher_id, title, instructions, time_limit_minutes, total_marks, passing_percentage, allow_retakes, max_attempts, is_published) VALUES
  (
    '55555555-5555-5555-5555-555555555502',
    '44444444-4444-4444-4444-444444444402',
    '33333333-3333-3333-3333-333333333302',
    'PostgreSQL Indexing Quiz',
    'Test your understanding of B-Tree, GIN, and query trade-offs.',
    10,
    10,
    60,
    TRUE,
    0,
    TRUE
  )
ON CONFLICT (concept_id) DO NOTHING;

INSERT INTO questions (quiz_id, question_type, prompt, options, correct_answer, explanation, marks, order_index) VALUES
  (
    '55555555-5555-5555-5555-555555555502',
    'mcq',
    'Which PostgreSQL index type is best suited for TSVECTOR full-text search and JSONB containment queries?',
    '["B-Tree", "GIN", "Hash", "BRIN"]'::jsonb,
    '"GIN"'::jsonb,
    'GIN (Generalized Inverted Index) indexes individual elements inside arrays, JSONB, and TSVECTOR documents.',
    2,
    1
  ),
  (
    '55555555-5555-5555-5555-555555555502',
    'true_false',
    'True or False: Adding more indexes always improves INSERT and UPDATE performance.',
    '["True", "False"]'::jsonb,
    '"False"'::jsonb,
    'Every additional index must be updated on INSERT, UPDATE, and DELETE, which adds write overhead.',
    2,
    2
  ),
  (
    '55555555-5555-5555-5555-555555555502',
    'fill_blank',
    'The default index type created by CREATE INDEX in PostgreSQL is ____.',
    '[]'::jsonb,
    '"B-Tree"'::jsonb,
    'PostgreSQL uses B-Tree as its default index type when USING is omitted.',
    2,
    3
  ),
  (
    '55555555-5555-5555-5555-555555555502',
    'matching',
    'Match each PostgreSQL scan/index term to its use case:',
    '{"left":["Sequential Scan","B-Tree Index","GIN Index"],"right":["Range & equality on scalar columns","Full-text search & arrays","Reads every row in the table"]}'::jsonb,
    '{"Sequential Scan":"Reads every row in the table","B-Tree Index":"Range & equality on scalar columns","GIN Index":"Full-text search & arrays"}'::jsonb,
    'Sequential scans read the whole table; B-Tree handles scalar ranges; GIN handles multi-value types.',
    2,
    4
  ),
  (
    '55555555-5555-5555-5555-555555555502',
    'short_answer',
    'What SQL command prefix lets you inspect whether PostgreSQL is using an Index Scan or Sequential Scan?',
    '[]'::jsonb,
    '{"keywords":["explain","analyze"]}'::jsonb,
    'EXPLAIN (and EXPLAIN ANALYZE) shows the query execution plan chosen by the PostgreSQL planner.',
    2,
    5
  );

-- Sample Reviews
INSERT INTO reviews (concept_id, student_id, rating, review_text) VALUES
  ('44444444-4444-4444-4444-444444444401', '33333333-3333-3333-3333-333333333303', 5, 'Loved switching between the video and the JavaScript BFS code snippet!'),
  ('44444444-4444-4444-4444-444444444402', '33333333-3333-3333-3333-333333333303', 5, 'Super clear explanation of GIN vs B-Tree.')
ON CONFLICT (concept_id, student_id) DO NOTHING;
