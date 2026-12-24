// @ts-check
/* English words that say nothing about what a prompt is about, and the verbs every prompt to a
   harness opens with. Words of other languages are kept: a wrong guess would hide real topics. */
export const STOP_WORDS = new Set(`a about above after again against all already also always am an and any anything are aren't around as at
back be because been before being below best better between both but by came can can't cannot come could couldn't did didn't do does doesn't doing don't done down during
each either else enough etc even ever every everything few first for from further get gets getting give go goes going gone good got great had has hasn't have haven't having he hello help her here hers hey hi him his how however
i i'd i'll i'm i've if in instead into is isn't it it's its itself just keep know last lead least let let's like likely look looks lot made make makes making many may maybe me mean might mine more most much must my
need needs never new next no none nor not nothing now of off ok okay old on once one ones only onto or other others our ours out over own
per perhaps please put quite rather really right run same say see seem seems set shall she should shouldn't show since so some something still such sure
take tell than thank thanks that that's the their them then there there's these they thing things think this those though three through to together too try two
under until up upon us use used uses using very want wants was wasn't way we we're we've well went were weren't what what's when where whether which while who whole whom whose why will with within without won't work works would wouldn't
yes yet you you're you've your yours add change check fix start stop write read update`.split(/\s+/))
