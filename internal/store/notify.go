package store

import "sync"

// notifier wakes long polls and the scheduler as soon as something they wait
// for is committed. It only carries a hint: receivers always read the database
// again and keep a slow periodic check, so a missed wake-up costs seconds.
type notifier struct {
	mu      sync.Mutex
	waiting map[string]chan struct{}
}

const SchedulerTopic = "scheduler"

func NodeTopic(nodeID string) string { return "node:" + nodeID }

// Changed returns a channel closed by the next change of the topic. Take it
// before reading the state, so a change in between is not lost.
func (s *Store) Changed(topic string) <-chan struct{} {
	s.notify.mu.Lock()
	defer s.notify.mu.Unlock()
	if s.notify.waiting == nil {
		s.notify.waiting = map[string]chan struct{}{}
	}
	channel := s.notify.waiting[topic]
	if channel == nil {
		channel = make(chan struct{})
		s.notify.waiting[topic] = channel
	}
	return channel
}

func (s *Store) changed(topics ...string) {
	s.notify.mu.Lock()
	defer s.notify.mu.Unlock()
	for _, topic := range topics {
		if channel := s.notify.waiting[topic]; channel != nil {
			close(channel)
			delete(s.notify.waiting, topic)
		}
	}
}
