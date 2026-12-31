<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: ' . (getenv('KANBAN_ORIGIN') ?: 'http://localhost:5173'));
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;

require __DIR__ . '/utils/pg.connect.php';
ini_set('display_errors', '0');

function fail($status, $message) {
    global $pg_db;
    if (pg_transaction_status($pg_db->link) !== PGSQL_TRANSACTION_IDLE) pg_query($pg_db->link, 'ROLLBACK');
    http_response_code($status);
    echo json_encode(['message' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

function queryIdeas($sql, $params = []) {
    global $pg_db;
    $result = pg_query_params($pg_db->link, $sql, $params);
    if (!$result) fail(500, 'Ошибка базы идей. Проверьте применение sql/ideas.sql');
    return $result;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (strtok($_SERVER['CONTENT_TYPE'] ?? '', ';') !== 'application/json') fail(415, 'Ожидается JSON');
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!is_string($id) || !preg_match('/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iD', $id)) fail(400, 'Неверный ID');
    $session = $data['session'] ?? '';
    if (!is_string($session) || !preg_match('/^[a-zA-Z0-9,-]{16,128}$/D', $session)) fail(401, 'Обновите страницу для входа');
    ini_set('session.use_cookies', '0');
    ini_set('session.use_strict_mode', '1');
    session_id($session);
    session_start();
    $actor = $_SESSION['actor'] ?? null;
    session_write_close();
    if (!$actor) fail(401, 'Сессия истекла. Обновите страницу');
    $action = $data['action'] ?? '';
    queryIdeas('BEGIN');
    $manager = (bool)pg_num_rows(queryIdeas('SELECT 1 FROM canban.canban_user WHERE tab_num=$1 AND role_id=2', [$actor]));
    if ($action !== 'create') {
        $row = pg_fetch_assoc(queryIdeas('SELECT author, archived, task_id, revision_requested, version FROM canban.canban_idea WHERE id=$1 FOR UPDATE', [$id]));
        if (!$row) fail(404, 'Идея не найдена');
        $own = (int)$row['author'] === $actor;
        if ($action !== 'delete_comment' && ($action === 'restore') !== ($row['archived'] === 't')) fail(409, 'Проверьте статус архива');
        if (!in_array($action, ['comment','vote','delete_comment'], true)) {
            if ($row['task_id'] !== null) fail(409, 'Идея уже одобрена');
            if ((int)$row['version'] !== ($data['version'] ?? null)) fail(409, 'Идея изменилась. Откройте раздел заново');
            queryIdeas('UPDATE canban.canban_idea SET version=version+1, updated_at=now() WHERE id=$1', [$id]);
        }
    }
    switch ($action) {
        case 'create':
        case 'edit':
            if ($action === 'edit' && !$own) fail(403, 'Изменить идею может только автор');
            $title = trim($data['title'] ?? '');
            $description = trim($data['description'] ?? '');
            if ($title === '' || $description === '') fail(400, 'Заполните поля');
            queryIdeas($action === 'create'
                ? 'INSERT INTO canban.canban_idea(id,author,title,description,category) VALUES($1,$2,$3,$4,$5)'
                : 'UPDATE canban.canban_idea SET
                    edited_at=CASE WHEN title IS DISTINCT FROM $3 OR description IS DISTINCT FROM $4
                        THEN now() ELSE edited_at END,
                    title=$3,description=$4,revision_requested=false,decision_comment=NULL WHERE id=$1 AND author=$2',
                $action === 'create' ? [$id,$actor,$title,$description,'Другое'] : [$id,$actor,$title,$description]);
            break;
        case 'approve':
            if (!$manager) fail(403, 'Подтверждать идеи может только руководитель');
            if ($row['revision_requested'] === 't') fail(409, 'Дождитесь доработки автора');
            $task = $data['task'] ?? [];
            $name = trim($task['name'] ?? '');
            $desc = trim($task['description'] ?? '');
            $score = $task['score'] ?? null;
            $quota = $task['quota'] ?? null;
            $limit = $task['max_teams'] ?? null;
            $deadline = $task['deadline'] ?? '';
            $initiator = (int)$row['author'];
            $date = DateTimeImmutable::createFromFormat('!Y-m-d', $deadline);
            if (!$date || $date->format('Y-m-d') !== $deadline || $name === '' || $desc === '' ||
                !is_int($score) || $score < 1 || $score > 2147483647 ||
                !in_array($quota,[1,2,3],true) || !in_array($limit,[1,2,3],true)) fail(400, 'Проверьте параметры задачи');
            $taskId = pg_fetch_result(queryIdeas('INSERT INTO canban.canban_task
                (name,description,score,quota,deadline,created_by_tab_num,initiator_tab_num,max_teams,status_id)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1) RETURNING id',
                [$name,$desc,$score,$quota,$deadline,$actor,$initiator,$limit]),0,0);
            queryIdeas('UPDATE canban.canban_idea SET task_id=$2, approved_by=$3, approved_at=now(), decision_comment=NULL WHERE id=$1',
                [$id,$taskId,$actor]);
            break;
        case 'revise':
        case 'archive':
        case 'withdraw':
            if ($action === 'withdraw' ? !$own : !$manager) fail(403, 'Недостаточно прав');
            $reason = $action === 'withdraw' ? 'Отозвана автором' : trim($data['reason'] ?? '');
            if ($action === 'revise' && $reason === '') fail(400, 'Укажите, что доработать');
            queryIdeas('UPDATE canban.canban_idea SET archived=$2, revision_requested=$3, decision_comment=$4 WHERE id=$1',
                [$id,$action === 'revise' ? 'f' : 't',$action === 'revise' ? 't' : 'f',$reason]);
            break;
        case 'restore':
            if (!$manager) fail(403, 'Восстановить может только руководитель');
            queryIdeas('UPDATE canban.canban_idea SET archived=false, decision_comment=NULL WHERE id=$1', [$id]);
            break;
        case 'vote':
            if ($own) fail(403, 'Нельзя голосовать за свою идею');
            if (!in_array($data['kind'] ?? null, [0,1,2,3], true)) fail(400, 'Неизвестная реакция');
            queryIdeas(!empty($data['enabled'])
                ? 'INSERT INTO canban.canban_idea_reaction(idea_id,author,kind) VALUES($1,$2,$3) ON CONFLICT DO NOTHING'
                : 'DELETE FROM canban.canban_idea_reaction WHERE idea_id=$1 AND author=$2 AND kind=$3',
                [$id,$actor,$data['kind']]);
            break;
        case 'comment':
            $text = trim($data['text'] ?? '');
            if ($text === '') fail(400, 'Введите комментарий');
            queryIdeas('INSERT INTO canban.canban_idea_comment(idea_id,author,body) VALUES($1,$2,$3)', [$id,$actor,$text]);
            break;
        case 'delete_comment':
            $commentId = $data['comment_id'] ?? '';
            if (!is_string($commentId) || !preg_match('/^[1-9][0-9]{0,18}$/D', $commentId)) fail(400, 'Неверный ID комментария');
            $deleted = queryIdeas('DELETE FROM canban.canban_idea_comment WHERE id=$1 AND idea_id=$2 AND (author=$3 OR $4::boolean)',
                [$commentId,$id,$actor,$manager ? 'true' : 'false']);
            if (!pg_affected_rows($deleted)) fail(403, 'Комментарий не найден или нет прав на удаление');
            break;
        default: fail(400, 'Неизвестное действие');
    }
    queryIdeas('COMMIT');
} elseif ($_SERVER['REQUEST_METHOD'] !== 'GET') fail(405, 'Метод не поддерживается');

$ideas = [];
queryIdeas('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
$list = queryIdeas('SELECT i.*, u.fio, extract(epoch from i.created)*1000 AS ms, extract(epoch from i.edited_at)*1000 AS edited_ms,
    a.fio AS manager, extract(epoch from i.approved_at)*1000 AS approved_ms,
    t.name,t.description AS task_description,t.score,t.quota,t.max_teams,t.deadline::date,
    t.initiator_tab_num,t.is_archived,t.approved_team_id,t.status_id,
    teams.total,teams.review,teams.participants
    FROM canban.canban_idea i JOIN canban.canban_user u ON u.tab_num=i.author
    LEFT JOIN canban.canban_user a ON a.tab_num=i.approved_by
    LEFT JOIN canban.canban_task t ON t.id=i.task_id
    LEFT JOIN LATERAL (
        SELECT count(distinct ct.id) AS total, bool_or(ct.status_id=2) AS review, count(ut.tab_num) AS participants
        FROM canban.canban_team ct LEFT JOIN canban.canban_user_team ut ON ut.team_id=ct.id
        WHERE ct.task_id=i.task_id AND ct.status_id IN (1,2,3)
    ) teams ON true ORDER BY i.created DESC');
foreach (pg_fetch_all($list) as $row) {
    $stage = match (true) {
        $row['approved_team_id'] !== null || $row['status_id'] === '3' => 'Реализована',
        $row['is_archived'] === 't' => 'Реализация приостановлена',
        $row['review'] === 't' => 'На проверке',
        (int)$row['total'] > 0 => 'В работе',
        default => 'В бэклоге'
    };
    $ideas[$row['id']] = [
        'id'=>$row['id'], 'title'=>$row['title'], 'description'=>$row['description'],
        'author'=>['tab_num'=>(int)$row['author'], 'fio'=>$row['fio']], 'created'=>(int)$row['ms'],
        'edited'=>$row['edited_ms'] === null ? null : (int)$row['edited_ms'],
        'version'=>(int)$row['version'], 'revision'=>$row['revision_requested']==='t', 'reason'=>$row['decision_comment'],
        'task'=>$row['task_id'] === null ? null : [
            'id'=>(int)$row['task_id'], 'name'=>$row['name'], 'description'=>$row['task_description'],
            'score'=>(int)$row['score'], 'quota'=>(int)$row['quota'], 'max_teams'=>(int)$row['max_teams'],
            'deadline'=>$row['deadline'], 'initiator_tab_num'=>(int)$row['initiator_tab_num'],
            'manager'=>$row['manager'], 'approved'=>(int)$row['approved_ms'], 'stage'=>$stage,
            'teams'=>(int)$row['total'], 'participants'=>(int)$row['participants']
        ],
        'archived'=>$row['archived']==='t', 'votes'=>[[],[],[],[]], 'comments'=>[]
    ];
}
foreach (pg_fetch_all(queryIdeas('SELECT r.idea_id,r.kind,u.tab_num,u.fio FROM canban.canban_idea_reaction r
    JOIN canban.canban_user u ON u.tab_num=r.author')) as $r) {
    $ideas[$r['idea_id']]['votes'][$r['kind']][] = ['tab_num'=>(int)$r['tab_num'], 'fio'=>$r['fio']];
}
foreach (pg_fetch_all(queryIdeas('SELECT c.id,c.idea_id,c.body,extract(epoch from c.created)*1000 AS ms,u.tab_num,u.fio
    FROM canban.canban_idea_comment c JOIN canban.canban_user u ON u.tab_num=c.author ORDER BY c.id')) as $c) {
    $ideas[$c['idea_id']]['comments'][] = ['id'=>(string)$c['id'], 'author'=>['tab_num'=>(int)$c['tab_num'],'fio'=>$c['fio']], 'text'=>$c['body'], 'created'=>(int)$c['ms']];
}
queryIdeas('COMMIT');
echo json_encode(array_values($ideas), JSON_UNESCAPED_UNICODE);
