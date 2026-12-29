package com.thrddqno.motomate.repository;

import com.thrddqno.motomate.entity.DeviceToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface DeviceTokenRepository extends JpaRepository<DeviceToken, UUID> {
    List<DeviceToken> findByUserId(UUID userId);
    Optional<DeviceToken> findByTokenHash(String tokenHash);

    @Modifying
    @Query("delete from DeviceToken dt where dt.tokenHash = :tokenHash and dt.user.id = :userId")
    void deleteByTokenHashAndUserId(@Param("tokenHash") String tokenHash, @Param("userId") UUID userId);

    @Modifying
    @Query("delete from DeviceToken dt where dt.id = :id and dt.user.id = :userId")
    void deleteByIdAndUserId(@Param("id") UUID id, @Param("userId") UUID userId);
}
