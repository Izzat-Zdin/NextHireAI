<?php

namespace Tests\Unit;

use App\Services\Interview\TopicChecker;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class TopicCheckerTest extends TestCase
{
    public function test_patterns_are_identical_to_the_browser_version(): void
    {
        $browser = file_get_contents(__DIR__.'/../../resources/js/modules/m3-mock-interview/services/topicCheck.ts');
        foreach ([...array_merge(...TopicChecker::THEMES), TopicChecker::WORK_WORDS] as $pattern) {
            $this->assertStringContainsString(substr($pattern, 0, -1), $browser);
        }
        $this->assertSame(count(TopicChecker::THEMES), preg_match_all('/^  \[\/.*\],$/m', $browser));
        $this->assertStringContainsString('"'.TopicChecker::PLAIN_WORDS.'"', $browser);
    }

    public static function answers(): array
    {
        return [
            'short but real' => ['on', "What's the difference between a stack and a queue? Give me a real use for each.", 'Stack is last in first out, queue is first in first out. Undo button uses stack and printer uses queue.'],
            'malay, real' => ['on', 'Ceritakan satu kesilapan anda yang menyusahkan orang lain. Bagaimana anda betulkannya?', 'Saya tersilap hantar fail lama kepada pensyarah. Saya terus maklumkan kumpulan dan hantar yang betul malam itu.'],
            'work story for another question' => ['weak', 'Why do you want to work for our company?', 'During my internship the report page was slow, so I added an index to the database.'],
            'cat story' => ['off', 'Tell me about a big goal you set for yourself. How did you reach it?', 'My cat is orange and he sleeps all day. He likes fish and he hates the rain.'],
            'malay cooking' => ['off', 'Kenapa anda memilih untuk memohon di syarikat kami?', 'Semalam saya masak nasi goreng dengan ibu saya. Kami letak telur, ayam dan cili.'],
            'question without a theme' => ['unknown', 'What happened next?', 'We went home.'],
        ];
    }

    #[DataProvider('answers')]
    public function test_topic_match(string $expected, string $question, string $answer): void
    {
        $this->assertSame($expected, TopicChecker::check($question, $answer));
    }
}
