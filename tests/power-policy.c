#include "power_policy.h"
#include <assert.h>
#include <stdio.h>

int main(void)
{
    const char* off_states[] = {
        "Screen Off", "Suspend", "Standby", "Power Off", "Off",
        "Screen Saver Ready", "Request Screen Saver", "", NULL
    };
    assert(power_state_allows_capture("Active", false));
    assert(power_state_allows_capture("Active", true));
    assert(!power_state_allows_capture("Screen Saver", false));
    assert(power_state_allows_capture("Screen Saver", true));
    for (unsigned i = 0; i < sizeof(off_states) / sizeof(off_states[0]); ++i) {
        assert(!power_state_allows_capture(off_states[i], false));
        assert(!power_state_allows_capture(off_states[i], true));
    }
    puts("Power policy passed: screensaver is opt-in; off/unknown states remain paused");
    return 0;
}
