"""Duplicate and repeat check-ins."""

from tests.test_walk_in import Shop


def test_same_visit_twice_returns_the_first_checkin():
    shop = Shop()
    body = shop.body()
    first = shop.public(body)
    second = shop.public(body)
    assert first.status_code == 201 and first.json()["data"]["already_checked_in"] is False
    assert second.status_code == 200 and second.json()["data"]["already_checked_in"] is True
    assert second.json()["data"]["id"] == first.json()["data"]["id"]
